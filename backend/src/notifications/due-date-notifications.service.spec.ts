import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import {
  DueDateNotificationsService,
  isCompletedColumnTitle,
  isTaskCompleted,
  buildDueDateDedupeKey,
} from './due-date-notifications.service';
import {
  DueDateSchedulerService,
  DUE_DATE_QUEUE_NAME,
  DUE_DATE_SCHEDULER_ID,
  DUE_DATE_JOB_NAME,
} from './due-date-scheduler.service';
import { NotificationsService } from './notifications.service';
import { NotificationEntity } from './entities/notification.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { BoardMemberEntity } from '../boards/entities/board-member.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { BoardGateway } from '../websocket/board.gateway';
import { NotificationType } from '../shared/enums/notification-type.enum';
import {
  getTimeZoneDayBounds,
  formatDateKeyInTimeZone,
  normalizeTimeZone,
} from './utils/timezone.util';
import { AddDueDateNotificationSupport1742000000000 } from '../database/migrations/1742000000000-AddDueDateNotificationSupport';

jest.mock('bullmq', () => {
  const mockQueueInstance = {
    upsertJobScheduler: jest.fn().mockResolvedValue({ id: 'sched-job-1' }),
    add: jest.fn().mockResolvedValue({ id: 'manual-job-1' }),
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
  };
  const mockWorkerInstance = {
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
  };

  return {
    Queue: jest.fn().mockImplementation(() => mockQueueInstance),
    Worker: jest.fn().mockImplementation((_name, processor) => {
      (mockWorkerInstance as any).__processor = processor;
      return mockWorkerInstance;
    }),
    __mockQueueInstance: mockQueueInstance,
    __mockWorkerInstance: mockWorkerInstance,
  };
});

describe('Task Due Date Notification System', () => {
  let dueDateService: DueDateNotificationsService;
  let notificationsService: NotificationsService;
  let notificationRepo: any;
  let taskRepo: any;
  let boardMemberRepo: any;
  let workspaceMemberRepo: any;
  let boardGateway: any;
  let configService: any;

  // Test IDs
  const workspaceId = 'ws-1111-1111-4111-8111-111111111111';
  const boardId = 'bd-1111-1111-4111-8111-111111111111';
  const boardTitle = 'Sprint 42: Platform Core';

  const ownerId = 'u-owner-1111-4111-8111-111111111111';
  const assigneeAId = 'u-assig-2222-4222-8222-222222222222';
  const assigneeBId = 'u-assig-3333-4333-8333-333333333333';
  const workspaceMemberId = 'u-wsmem-4444-4444-8444-444444444444';
  const explicitBoardMemberId = 'u-bdmem-5555-4555-8555-555555555555';
  const outsiderId = 'u-outsi-6666-4666-8666-666666666666';

  let storedNotifications: NotificationEntity[];
  let storedTasks: TaskEntity[];
  let storedBoardMembers: Array<{ boardId: string; userId: string }>;
  let storedWorkspaceMembers: Array<{ workspaceId: string; userId: string }>;
  let configuredTimezone: string;
  let nextNotificationId: number;

  const makeTask = (overrides: Partial<TaskEntity> = {}): TaskEntity => {
    const id = overrides.id || 'task-1111-1111-4111-8111-111111111111';
    return {
      id,
      boardId,
      columnId: 'col-in-progress',
      title: 'Finalize API rate limiting',
      description: null,
      position: 1000,
      priority: 'HIGH' as any,
      dueDate: new Date('2026-11-18T12:00:00.000Z'),
      createdById: ownerId,
      version: 1,
      isArchived: false,
      board: {
        id: boardId,
        workspaceId,
        title: boardTitle,
        createdById: ownerId,
        isArchived: false,
      } as any,
      column: {
        id: 'col-in-progress',
        boardId,
        title: 'In Progress',
        isArchived: false,
      } as any,
      assignees: [],
      ...overrides,
    } as TaskEntity;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    storedNotifications = [];
    storedTasks = [];
    configuredTimezone = 'UTC';
    nextNotificationId = 1;

    // Default board & workspace memberships:
    // - Owner is in both board_members and workspace_members (tests deduplication)
    // - Assignee A, Assignee B, Workspace Member are in workspace_members
    // - Explicit Board Member is in board_members
    // - Outsider is in NEITHER
    storedBoardMembers = [
      { boardId, userId: ownerId },
      { boardId, userId: explicitBoardMemberId },
    ];
    storedWorkspaceMembers = [
      { workspaceId, userId: ownerId },
      { workspaceId, userId: assigneeAId },
      { workspaceId, userId: assigneeBId },
      { workspaceId, userId: workspaceMemberId },
    ];

    notificationRepo = {
      create: jest.fn().mockImplementation((dto) => ({
        isRead: false,
        createdAt: new Date(),
        ...dto,
      })),
      save: jest.fn().mockImplementation(async (entity) => {
        // Simulate PostgreSQL unique partial index on (user_id, type, dedupe_key)
        if (entity.dedupeKey) {
          const duplicate = storedNotifications.find(
            (n) =>
              n.userId === entity.userId &&
              n.type === entity.type &&
              n.dedupeKey === entity.dedupeKey,
          );
          if (duplicate) {
            const err: any = new Error('duplicate key value violates unique constraint');
            err.code = '23505';
            throw err;
          }
        }
        const saved: NotificationEntity = {
          id: entity.id || `notif-${nextNotificationId++}`,
          ...entity,
        };
        storedNotifications.push(saved);
        return saved;
      }),
      findOne: jest.fn().mockImplementation(async ({ where }) => {
        return (
          storedNotifications.find((n) => {
            if (where.id && n.id !== where.id) return false;
            if (where.userId && n.userId !== where.userId) return false;
            if (where.type && n.type !== where.type) return false;
            if (where.dedupeKey !== undefined && n.dedupeKey !== where.dedupeKey)
              return false;
            return true;
          }) || null
        );
      }),
      find: jest.fn().mockImplementation(async ({ where }) => {
        return storedNotifications.filter((n) => n.userId === where.userId);
      }),
      update: jest.fn().mockResolvedValue({ affected: 0 }),
    };

    // QueryBuilder mock that faithfully applies the due-date window and active flags
    taskRepo = {
      createQueryBuilder: jest.fn().mockImplementation(() => {
        let startUtc: Date | null = null;
        let endUtc: Date | null = null;
        const qb: any = {
          innerJoinAndSelect: jest.fn().mockReturnThis(),
          leftJoinAndSelect: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockImplementation((clause: string, params?: any) => {
            if (clause.includes('>= :startUtc') && params?.startUtc) {
              startUtc = params.startUtc;
            }
            if (clause.includes('< :endUtc') && params?.endUtc) {
              endUtc = params.endUtc;
            }
            return qb;
          }),
          getMany: jest.fn().mockImplementation(async () => {
            return storedTasks.filter((task) => {
              if (!task.dueDate) return false;
              if (task.isArchived) return false;
              if (task.board?.isArchived) return false;
              if (task.column?.isArchived) return false;
              const dueTime = new Date(task.dueDate).getTime();
              if (startUtc && dueTime < startUtc.getTime()) return false;
              if (endUtc && dueTime >= endUtc.getTime()) return false;
              return true;
            });
          }),
        };
        return qb;
      }),
    };

    boardMemberRepo = {
      find: jest.fn().mockImplementation(async ({ where }) =>
        storedBoardMembers.filter((m) => m.boardId === where.boardId),
      ),
    };

    workspaceMemberRepo = {
      find: jest.fn().mockImplementation(async ({ where }) =>
        storedWorkspaceMembers.filter((m) => m.workspaceId === where.workspaceId),
      ),
    };

    boardGateway = {
      broadcastNotification: jest.fn(),
    };

    configService = {
      get: jest.fn().mockImplementation((key: string, defaultVal?: any) => {
        if (key === 'timezone') return configuredTimezone;
        if (key === 'dueDateScheduler.enabled') return true;
        if (key === 'dueDateScheduler.cron') return '*/15 * * * *';
        if (key === 'redis.host') return 'localhost';
        if (key === 'redis.port') return 6379;
        if (key === 'redis.password') return undefined;
        return defaultVal;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        DueDateNotificationsService,
        { provide: getRepositoryToken(NotificationEntity), useValue: notificationRepo },
        { provide: getRepositoryToken(TaskEntity), useValue: taskRepo },
        { provide: getRepositoryToken(BoardMemberEntity), useValue: boardMemberRepo },
        {
          provide: getRepositoryToken(WorkspaceMemberEntity),
          useValue: workspaceMemberRepo,
        },
        { provide: BoardGateway, useValue: boardGateway },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    notificationsService = module.get<NotificationsService>(NotificationsService);
    dueDateService = module.get<DueDateNotificationsService>(
      DueDateNotificationsService,
    );
  });

  describe('Scenario 1: Task Has an Assignee', () => {
    it('notifies ONLY the assigned member with exact message, metadata, link, and WebSocket event', async () => {
      const dueDate = new Date('2026-11-18T00:00:00.000Z');
      const task = makeTask({
        id: 'task-assigned-1',
        title: 'Ship OAuth PKCE flow',
        dueDate,
        assignees: [{ taskId: 'task-assigned-1', userId: assigneeAId } as any],
      });
      storedTasks.push(task);

      const summary = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T09:00:00.000Z'),
      );

      expect(summary.tasksChecked).toBe(1);
      expect(summary.notificationsCreated).toBe(1);
      expect(summary.duplicatesSkipped).toBe(0);
      expect(storedNotifications).toHaveLength(1);

      const notif = storedNotifications[0];
      expect(notif.userId).toBe(assigneeAId);
      expect(notif.type).toBe(NotificationType.TASK_DUE_TODAY);
      expect(notif.message).toBe(
        'Today is the due date for your task: Ship OAuth PKCE flow.',
      );
      expect(notif.link).toBe(`/boards/${boardId}?taskId=task-assigned-1`);
      expect(notif.metadata).toEqual(
        expect.objectContaining({
          taskId: 'task-assigned-1',
          taskTitle: 'Ship OAuth PKCE flow',
          boardId,
          workspaceId,
          dueDate: dueDate.toISOString(),
          dueDateKey: '2026-11-18',
          scenario: 'ASSIGNED',
        }),
      );

      // Workspace owner, explicit board member, and other workspace members must NOT be notified
      const notifiedUserIds = storedNotifications.map((n) => n.userId);
      expect(notifiedUserIds).not.toContain(ownerId);
      expect(notifiedUserIds).not.toContain(workspaceMemberId);
      expect(notifiedUserIds).not.toContain(explicitBoardMemberId);
      expect(notifiedUserIds).not.toContain(outsiderId);

      // Real-time WebSocket broadcast delivered to assignee only
      expect(boardGateway.broadcastNotification).toHaveBeenCalledTimes(1);
      expect(boardGateway.broadcastNotification).toHaveBeenCalledWith(
        assigneeAId,
        notif,
      );
    });

    it('notifies ALL assignees when a task has multiple assignees and excludes non-assignees', async () => {
      const task = makeTask({
        id: 'task-multi-assignee',
        title: 'Database failover drill',
        dueDate: new Date('2026-11-18T15:00:00.000Z'),
        assignees: [
          { taskId: 'task-multi-assignee', userId: assigneeAId } as any,
          { taskId: 'task-multi-assignee', userId: assigneeBId } as any,
        ],
      });
      storedTasks.push(task);

      const summary = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T08:00:00.000Z'),
      );

      expect(summary.notificationsCreated).toBe(2);
      const notifiedIds = storedNotifications.map((n) => n.userId);
      expect(notifiedIds).toEqual(expect.arrayContaining([assigneeAId, assigneeBId]));
      expect(notifiedIds).toHaveLength(2);
      expect(notifiedIds).not.toContain(ownerId);
      expect(notifiedIds).not.toContain(workspaceMemberId);
      expect(boardGateway.broadcastNotification).toHaveBeenCalledTimes(2);
    });
  });

  describe('Scenario 2: Task Has No Assignee', () => {
    it('notifies every authorized board member (including board owner) exactly once and excludes unauthorized users', async () => {
      const dueDate = new Date('2026-11-18T00:00:00.000Z');
      const task = makeTask({
        id: 'task-unassigned-1',
        title: 'Audit production alerts',
        dueDate,
        assignees: [],
      });
      storedTasks.push(task);

      const summary = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T10:00:00.000Z'),
      );

      // Authorized board members: ownerId (in both tables -> must appear ONCE),
      // explicitBoardMemberId, assigneeAId, assigneeBId, workspaceMemberId = 5 unique users
      expect(summary.notificationsCreated).toBe(5);
      expect(storedNotifications).toHaveLength(5);

      const notifiedIds = storedNotifications.map((n) => n.userId);
      expect(new Set(notifiedIds).size).toBe(5);
      expect(notifiedIds).toEqual(
        expect.arrayContaining([
          ownerId,
          explicitBoardMemberId,
          assigneeAId,
          assigneeBId,
          workspaceMemberId,
        ]),
      );
      expect(notifiedIds).not.toContain(outsiderId);

      // Check exact Scenario 2 message, metadata, and link
      for (const notif of storedNotifications) {
        expect(notif.type).toBe(NotificationType.TASK_DUE_TODAY);
        expect(notif.message).toBe(
          `Today is the due date for an unassigned task: Audit production alerts in board ${boardTitle}.`,
        );
        expect(notif.link).toBe(`/boards/${boardId}?taskId=task-unassigned-1`);
        expect(notif.metadata).toEqual(
          expect.objectContaining({
            taskId: 'task-unassigned-1',
            taskTitle: 'Audit production alerts',
            boardId,
            workspaceId,
            dueDate: dueDate.toISOString(),
            scenario: 'UNASSIGNED',
          }),
        );
      }

      expect(boardGateway.broadcastNotification).toHaveBeenCalledTimes(5);
    });

    it('does NOT notify the board owner if they lost access to the board', async () => {
      storedBoardMembers = [{ boardId, userId: explicitBoardMemberId }];
      storedWorkspaceMembers = [{ workspaceId, userId: workspaceMemberId }];

      storedTasks.push(
        makeTask({
          id: 'task-owner-lost-access',
          title: 'Unassigned security review',
          dueDate: new Date('2026-11-18T00:00:00.000Z'),
          assignees: [],
        }),
      );

      await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T10:00:00.000Z'),
      );

      const notifiedIds = storedNotifications.map((n) => n.userId);
      expect(notifiedIds).toEqual(
        expect.arrayContaining([explicitBoardMemberId, workspaceMemberId]),
      );
      expect(notifiedIds).not.toContain(ownerId);
    });
  });

  describe('Important Conditions & Edge Cases', () => {
    it('does NOT send notifications for completed tasks (Done / Completed / Archived)', async () => {
      storedTasks.push(
        makeTask({
          id: 'task-done',
          title: 'Finished task',
          column: { id: 'col-done', boardId, title: 'Done', isArchived: false } as any,
          assignees: [{ taskId: 'task-done', userId: assigneeAId } as any],
        }),
        makeTask({
          id: 'task-completed',
          title: 'Completed task',
          column: {
            id: 'col-comp',
            boardId,
            title: 'Completed ✅',
            isArchived: false,
          } as any,
          assignees: [],
        }),
        makeTask({
          id: 'task-archived',
          title: 'Archived task',
          isArchived: true,
          assignees: [{ taskId: 'task-archived', userId: assigneeAId } as any],
        }),
      );

      const summary = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T10:00:00.000Z'),
      );

      expect(summary.notificationsCreated).toBe(0);
      expect(storedNotifications).toHaveLength(0);
      expect(boardGateway.broadcastNotification).not.toHaveBeenCalled();

      // Verify helper directly
      expect(isCompletedColumnTitle('Done')).toBe(true);
      expect(isCompletedColumnTitle('COMPLETED')).toBe(true);
      expect(isCompletedColumnTitle('Finished')).toBe(true);
      expect(isCompletedColumnTitle('Closed')).toBe(true);
      expect(isCompletedColumnTitle('In Progress')).toBe(false);
      expect(isCompletedColumnTitle('Not Done')).toBe(false);
      expect(
        isTaskCompleted({
          isArchived: false,
          board: { isArchived: true },
          column: { isArchived: false, title: 'To Do' },
        }),
      ).toBe(true);
    });

    it('uses the updated due date when a task due date changes', async () => {
      const task = makeTask({
        id: 'task-rescheduled',
        title: 'Release v2.0',
        dueDate: new Date('2026-11-18T00:00:00.000Z'),
        assignees: [{ taskId: 'task-rescheduled', userId: assigneeAId } as any],
      });
      storedTasks.push(task);

      // Day 1 (Nov 18): notification sent for Nov 18
      const day1 = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T09:00:00.000Z'),
      );
      expect(day1.notificationsCreated).toBe(1);

      // User postpones due date to Nov 22
      task.dueDate = new Date('2026-11-22T00:00:00.000Z');

      // Nov 19: should NOT notify
      const day2 = await dueDateService.processDueDateNotifications(
        new Date('2026-11-19T09:00:00.000Z'),
      );
      expect(day2.notificationsCreated).toBe(0);

      // Nov 22: new due date arrives -> MUST notify with new dedupeKey
      const day3 = await dueDateService.processDueDateNotifications(
        new Date('2026-11-22T09:00:00.000Z'),
      );
      expect(day3.notificationsCreated).toBe(1);
      expect(storedNotifications).toHaveLength(2);
      expect(storedNotifications[0].dedupeKey).toBe(
        buildDueDateDedupeKey('task-rescheduled', '2026-11-18'),
      );
      expect(storedNotifications[1].dedupeKey).toBe(
        buildDueDateDedupeKey('task-rescheduled', '2026-11-22'),
      );
      expect(storedNotifications[1].metadata?.dueDate).toBe(
        '2026-11-22T00:00:00.000Z',
      );
    });

    it('does NOT send notifications for deleted tasks', async () => {
      const task = makeTask({
        id: 'task-to-delete',
        title: 'Temporary task',
        dueDate: new Date('2026-11-18T00:00:00.000Z'),
        assignees: [{ taskId: 'task-to-delete', userId: assigneeAId } as any],
      });
      storedTasks.push(task);

      // Delete task before job executes
      storedTasks = storedTasks.filter((t) => t.id !== 'task-to-delete');

      const summary = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T09:00:00.000Z'),
      );
      expect(summary.tasksChecked).toBe(0);
      expect(summary.notificationsCreated).toBe(0);
      expect(storedNotifications).toHaveLength(0);
    });

    it('does NOT notify a removed assignee before the due date', async () => {
      const task = makeTask({
        id: 'task-assignee-removed',
        title: 'Write migration guide',
        dueDate: new Date('2026-11-18T00:00:00.000Z'),
        assignees: [
          { taskId: 'task-assignee-removed', userId: assigneeAId } as any,
          { taskId: 'task-assignee-removed', userId: assigneeBId } as any,
        ],
      });
      storedTasks.push(task);

      // Remove assigneeA before due date job runs
      task.assignees = task.assignees.filter((a) => a.userId !== assigneeAId);

      await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T09:00:00.000Z'),
      );

      const notifiedIds = storedNotifications.map((n) => n.userId);
      expect(notifiedIds).toEqual([assigneeBId]);
      expect(notifiedIds).not.toContain(assigneeAId);
    });

    it('does NOT notify a member who lost board access (both assigned and unassigned cases)', async () => {
      // Remove assigneeA and explicitBoardMember from workspace & board access
      storedWorkspaceMembers = storedWorkspaceMembers.filter(
        (m) => m.userId !== assigneeAId,
      );
      storedBoardMembers = storedBoardMembers.filter(
        (m) => m.userId !== explicitBoardMemberId,
      );

      storedTasks.push(
        // Stale assignee record for assigneeA + valid assigneeB
        makeTask({
          id: 'task-revoked-assignee',
          title: 'Private billing migration',
          dueDate: new Date('2026-11-18T00:00:00.000Z'),
          assignees: [
            { taskId: 'task-revoked-assignee', userId: assigneeAId } as any,
            { taskId: 'task-revoked-assignee', userId: assigneeBId } as any,
          ],
        }),
        // Unassigned task: neither assigneeA nor explicitBoardMember should get notified
        makeTask({
          id: 'task-revoked-board-member',
          title: 'Open backlog cleanup',
          dueDate: new Date('2026-11-18T00:00:00.000Z'),
          assignees: [],
        }),
      );

      await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T09:00:00.000Z'),
      );

      const task1Recipients = storedNotifications
        .filter((n) => n.metadata?.taskId === 'task-revoked-assignee')
        .map((n) => n.userId);
      expect(task1Recipients).toEqual([assigneeBId]);

      const task2Recipients = storedNotifications
        .filter((n) => n.metadata?.taskId === 'task-revoked-board-member')
        .map((n) => n.userId);
      expect(task2Recipients).toEqual(
        expect.arrayContaining([ownerId, assigneeBId, workspaceMemberId]),
      );
      expect(task2Recipients).not.toContain(assigneeAId);
      expect(task2Recipients).not.toContain(explicitBoardMemberId);
      expect(task2Recipients).not.toContain(outsiderId);
    });

    it('prevents duplicate notifications across repeated job runs and concurrent DB unique collisions', async () => {
      storedTasks.push(
        makeTask({
          id: 'task-dedupe',
          title: 'Verify idempotency',
          dueDate: new Date('2026-11-18T00:00:00.000Z'),
          assignees: [{ taskId: 'task-dedupe', userId: assigneeAId } as any],
        }),
      );

      // Run 1
      const run1 = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T00:05:00.000Z'),
      );
      expect(run1.notificationsCreated).toBe(1);
      expect(run1.duplicatesSkipped).toBe(0);

      // Run 2 & Run 3 on the same day
      const run2 = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T06:00:00.000Z'),
      );
      const run3 = await dueDateService.processDueDateNotifications(
        new Date('2026-11-18T23:55:00.000Z'),
      );

      expect(run2.notificationsCreated).toBe(0);
      expect(run2.duplicatesSkipped).toBe(1);
      expect(run3.notificationsCreated).toBe(0);
      expect(run3.duplicatesSkipped).toBe(1);
      expect(storedNotifications).toHaveLength(1);
      expect(boardGateway.broadcastNotification).toHaveBeenCalledTimes(1);

      // Simulate race condition: findOne initially returns null, save hits 23505 unique constraint
      const existing = storedNotifications[0];
      notificationRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existing);

      const raceResult = await notificationsService.createIfNotExists({
        userId: assigneeAId,
        type: NotificationType.TASK_DUE_TODAY,
        title: 'Task Due Today',
        message: 'Today is the due date for your task: Verify idempotency.',
        dedupeKey: buildDueDateDedupeKey('task-dedupe', '2026-11-18'),
      });

      expect(raceResult.created).toBe(false);
      expect(raceResult.notification.id).toBe(existing.id);
    });
  });

  describe('Timezone Consistency', () => {
    it('computes accurate local day boundaries across UTC, Asia/Kolkata, and America/New_York (including DST)', () => {
      // Asia/Kolkata (UTC+05:30): 2026-11-18 00:00 IST = 2026-11-17T18:30:00.000Z
      const istBounds = getTimeZoneDayBounds(
        new Date('2026-11-18T01:00:00.000Z'),
        'Asia/Kolkata',
      );
      expect(istBounds.dateKey).toBe('2026-11-18');
      expect(istBounds.startUtc.toISOString()).toBe('2026-11-17T18:30:00.000Z');
      expect(istBounds.endUtc.toISOString()).toBe('2026-11-18T18:30:00.000Z');

      // America/New_York DST fall-back day (2026-11-01): 25-hour local day
      const nyDstBounds = getTimeZoneDayBounds(
        new Date('2026-11-01T12:00:00.000Z'),
        'America/New_York',
      );
      expect(nyDstBounds.dateKey).toBe('2026-11-01');
      expect(nyDstBounds.startUtc.toISOString()).toBe('2026-11-01T04:00:00.000Z');
      expect(nyDstBounds.endUtc.toISOString()).toBe('2026-11-02T05:00:00.000Z');

      // Invalid timezone gracefully falls back to UTC
      expect(normalizeTimeZone('Mars/Olympus_Mons')).toBe('UTC');
      expect(
        formatDateKeyInTimeZone(new Date('2026-11-17T20:00:00.000Z'), 'Asia/Kolkata'),
      ).toBe('2026-11-18');
    });

    it('uses the configured application timezone when selecting tasks due today', async () => {
      configuredTimezone = 'Asia/Kolkata'; // UTC+05:30

      // 2026-11-17T19:00:00Z is 2026-11-18 00:30 IST (today in IST!)
      // 2026-11-17T18:00:00Z is 2026-11-17 23:30 IST (yesterday in IST!)
      storedTasks.push(
        makeTask({
          id: 'task-ist-today',
          title: 'IST Morning Task',
          dueDate: new Date('2026-11-17T19:00:00.000Z'),
          assignees: [{ taskId: 'task-ist-today', userId: assigneeAId } as any],
        }),
        makeTask({
          id: 'task-ist-yesterday',
          title: 'IST Yesterday Task',
          dueDate: new Date('2026-11-17T18:00:00.000Z'),
          assignees: [{ taskId: 'task-ist-yesterday', userId: assigneeAId } as any],
        }),
      );

      const summary = await dueDateService.processDueDateNotifications(
        new Date('2026-11-17T20:00:00.000Z'), // 01:30 AM IST on Nov 18
      );

      expect(summary.timeZone).toBe('Asia/Kolkata');
      expect(summary.dateKey).toBe('2026-11-18');
      expect(summary.tasksChecked).toBe(1);
      expect(summary.notificationsCreated).toBe(1);
      expect(storedNotifications[0].metadata?.taskId).toBe('task-ist-today');
    });
  });

  describe('BullMQ Scheduler Lifecycle & Server Restarts', () => {
    it('registers an idempotent BullMQ job scheduler on startup and handles restarts safely without duplicates', async () => {
      const bullmqMock = jest.requireMock('bullmq');
      configuredTimezone = 'Asia/Kolkata';

      storedTasks.push(
        makeTask({
          id: 'task-restart-safe',
          title: 'Verify restart safety',
          dueDate: new Date('2026-11-18T02:00:00.000Z'),
          assignees: [{ taskId: 'task-restart-safe', userId: assigneeAId } as any],
        }),
      );

      // Boot #1
      const scheduler1 = new DueDateSchedulerService(
        configService,
        dueDateService,
      );
      await scheduler1.onApplicationBootstrap();

      expect(Queue).toHaveBeenCalledWith(
        DUE_DATE_QUEUE_NAME,
        expect.objectContaining({
          connection: expect.objectContaining({
            host: 'localhost',
            port: 6379,
            maxRetriesPerRequest: null,
          }),
        }),
      );
      expect(Worker).toHaveBeenCalledWith(
        DUE_DATE_QUEUE_NAME,
        expect.any(Function),
        expect.objectContaining({ concurrency: 1 }),
      );
      expect(bullmqMock.__mockQueueInstance.upsertJobScheduler).toHaveBeenCalledWith(
        DUE_DATE_SCHEDULER_ID,
        {
          pattern: '*/15 * * * *',
          tz: 'Asia/Kolkata',
          immediately: true,
        },
        expect.objectContaining({
          name: DUE_DATE_JOB_NAME,
          opts: expect.objectContaining({
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
          }),
        }),
      );

      // Simulate worker running the scheduled job before server restart
      const firstRun = await bullmqMock.__mockWorkerInstance.__processor({
        id: 'job-1',
        name: DUE_DATE_JOB_NAME,
        data: {
          trigger: 'scheduled',
          referenceDateIso: '2026-11-18T03:00:00.000Z',
        },
      });
      expect(firstRun.notificationsCreated).toBe(1);

      // Graceful shutdown (server stops)
      await scheduler1.onModuleDestroy();
      expect(bullmqMock.__mockWorkerInstance.close).toHaveBeenCalledTimes(1);
      expect(bullmqMock.__mockQueueInstance.close).toHaveBeenCalledTimes(1);

      // Boot #2 (server restarts and runs immediate catch-up check)
      const scheduler2 = new DueDateSchedulerService(
        configService,
        dueDateService,
      );
      await scheduler2.onApplicationBootstrap();

      const secondRun = await bullmqMock.__mockWorkerInstance.__processor({
        id: 'job-2-after-restart',
        name: DUE_DATE_JOB_NAME,
        data: {
          trigger: 'scheduled',
          referenceDateIso: '2026-11-18T03:05:00.000Z',
        },
      });

      // Zero duplicate notifications after server restart!
      expect(secondRun.notificationsCreated).toBe(0);
      expect(secondRun.duplicatesSkipped).toBe(1);
      expect(storedNotifications).toHaveLength(1);
      expect(boardGateway.broadcastNotification).toHaveBeenCalledTimes(1);

      await scheduler2.onModuleDestroy();
    });

    it('skips BullMQ initialization cleanly when scheduler is disabled', async () => {
      configService.get.mockImplementation((key: string, defaultVal?: any) => {
        if (key === 'dueDateScheduler.enabled') return false;
        return defaultVal;
      });

      const scheduler = new DueDateSchedulerService(configService, dueDateService);
      await scheduler.onApplicationBootstrap();

      expect(Queue).not.toHaveBeenCalled();
      expect(Worker).not.toHaveBeenCalled();
    });
  });

  describe('Database Migration: AddDueDateNotificationSupport', () => {
    it('adds TASK_DUE_TODAY enum value, metadata & dedupe_key columns, and partial indexes in up()', async () => {
      const executedSql: string[] = [];
      const mockQueryRunner: any = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          executedSql.push(sql);
        }),
      };

      const migration = new AddDueDateNotificationSupport1742000000000();
      await migration.up(mockQueryRunner);

      const fullSql = executedSql.join('\n');
      expect(fullSql).toContain("ADD VALUE IF NOT EXISTS 'TASK_DUE_TODAY'");
      expect(fullSql).toContain('ADD COLUMN IF NOT EXISTS "metadata" jsonb');
      expect(fullSql).toContain(
        'ADD COLUMN IF NOT EXISTS "dedupe_key" varchar(255)',
      );
      expect(fullSql).toContain(
        'CREATE UNIQUE INDEX IF NOT EXISTS "UQ_notifications_user_type_dedupe_key"',
      );
      expect(fullSql).toContain(
        'CREATE INDEX IF NOT EXISTS "IDX_tasks_due_date_active"',
      );
    });

    it('cleanly reverts indexes and columns in down()', async () => {
      const executedSql: string[] = [];
      const mockQueryRunner: any = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          executedSql.push(sql);
        }),
      };

      const migration = new AddDueDateNotificationSupport1742000000000();
      await migration.down(mockQueryRunner);

      const fullSql = executedSql.join('\n');
      expect(fullSql).toContain('DROP INDEX IF EXISTS "IDX_tasks_due_date_active"');
      expect(fullSql).toContain(
        'DROP INDEX IF EXISTS "UQ_notifications_user_type_dedupe_key"',
      );
      expect(fullSql).toContain('DROP COLUMN IF EXISTS "dedupe_key"');
      expect(fullSql).toContain('DROP COLUMN IF EXISTS "metadata"');
    });
  });
});
