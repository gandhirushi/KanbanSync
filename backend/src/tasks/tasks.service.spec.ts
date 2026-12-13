import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { TasksService } from './tasks.service';
import { TaskEntity } from './entities/task.entity';
import { TaskAssigneeEntity } from './entities/task-assignee.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { UserEntity } from '../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { BoardGateway } from '../websocket/board.gateway';
import { NotificationType } from '../shared/enums/notification-type.enum';
import { TaskPriority } from '../shared/enums/task-priority.enum';
import { ActivityAction } from '../shared/enums/activity-action.enum';

describe('TasksService - Multiple Assignees per Task', () => {
  let service: TasksService;
  let taskRepo: any;
  let assigneeRepo: any;
  let columnRepo: any;
  let boardRepo: any;
  let workspaceRepo: any;
  let userRepo: any;
  let workspaceMemberRepo: any;
  let activityLogRepo: any;
  let notificationsService: any;
  let boardGateway: any;
  let dataSource: any;

  // Test Fixtures
  const mockWorkspaceId = '11111111-0000-0000-0000-000000000001';
  const mockBoardId = '22222222-0000-0000-0000-000000000002';
  const mockColumnId = '33333333-0000-0000-0000-000000000003';
  const mockTaskId = '44444444-0000-0000-0000-000000000004';

  const mockUserCreator = {
    id: 'user-creator-id',
    name: 'Alice Creator',
    email: 'alice@company.com',
  };
  const mockUserAssigneeA = {
    id: 'user-assignee-a-id',
    name: 'Bob Developer',
    email: 'bob@company.com',
  };
  const mockUserAssigneeB = {
    id: 'user-assignee-b-id',
    name: 'Carol Designer',
    email: 'carol@company.com',
  };
  const mockUserAssigneeC = {
    id: 'user-assignee-c-id',
    name: 'David Tester',
    email: 'david@company.com',
  };
  const mockUserOutsider = {
    id: 'user-outsider-id',
    name: 'Outsider User',
    email: 'outsider@other.com',
  };

  const mockWorkspace = {
    id: mockWorkspaceId,
    name: 'Engineering Workspace',
    slug: 'engineering',
  };

  const mockBoard = {
    id: mockBoardId,
    workspaceId: mockWorkspaceId,
    title: 'Sprint 24 Board',
  };

  const mockColumn = {
    id: mockColumnId,
    boardId: mockBoardId,
    title: 'In Progress',
    position: 1000,
  };

  // In-memory data store for stateful scenario verification
  let storedTasks: Record<string, any>;
  let storedAssignees: TaskAssigneeEntity[];

  beforeEach(async () => {
    storedTasks = {};
    storedAssignees = [];

    // Pre-populate mock task
    storedTasks[mockTaskId] = {
      id: mockTaskId,
      boardId: mockBoardId,
      columnId: mockColumnId,
      title: 'Implement Multi-Assignee Feature',
      description: 'Support multiple assignees per task',
      priority: TaskPriority.HIGH,
      dueDate: new Date('2026-12-01T00:00:00Z'),
      version: 1,
      isArchived: false,
      createdBy: mockUserCreator.id,
      updatedBy: mockUserCreator.id,
      position: 65536,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    taskRepo = {
      create: jest.fn().mockImplementation((dto) => ({
        id: dto.id || `task-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        version: 1,
        isArchived: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...dto,
      })),
      save: jest.fn().mockImplementation(async (task) => {
        storedTasks[task.id] = { ...storedTasks[task.id], ...task };
        return storedTasks[task.id];
      }),
      findOne: jest.fn().mockImplementation(async ({ where, relations }) => {
        const t = storedTasks[where.id];
        if (!t) return null;
        if (relations?.includes('assignees')) {
          const taskAssignees = storedAssignees
            .filter((a) => a.taskId === t.id)
            .map((a) => {
              const allUsers = [
                mockUserCreator,
                mockUserAssigneeA,
                mockUserAssigneeB,
                mockUserAssigneeC,
                mockUserOutsider,
              ];
              const u = allUsers.find((usr) => usr.id === a.userId);
              return { ...a, user: u };
            });
          return {
            ...t,
            assignees: taskAssignees,
            board: mockBoard,
            column: mockColumn,
            creator: mockUserCreator,
            comments: [],
          };
        }
        return { ...t };
      }),
      remove: jest.fn().mockImplementation(async (task) => {
        delete storedTasks[task.id];
        storedAssignees = storedAssignees.filter((a) => a.taskId !== task.id);
        return task;
      }),
    };

    assigneeRepo = {
      create: jest.fn().mockImplementation((dto) => ({
        assignedAt: dto.assignedAt || new Date(),
        ...dto,
      })),
      save: jest.fn().mockImplementation(async (items) => {
        const arr = Array.isArray(items) ? items : [items];
        for (const item of arr) {
          storedAssignees.push({ ...item });
        }
        return items;
      }),
      find: jest.fn().mockImplementation(async ({ where }) => {
        return storedAssignees.filter((a) => a.taskId === where.taskId);
      }),
      delete: jest.fn().mockImplementation(async (criteria) => {
        const { taskId, userId } = criteria;
        if (userId && typeof userId === 'object' && userId._type === 'in') {
          const allowedIds = userId._value;
          storedAssignees = storedAssignees.filter(
            (a) => !(a.taskId === taskId && allowedIds.includes(a.userId)),
          );
        } else if (userId) {
          storedAssignees = storedAssignees.filter(
            (a) => !(a.taskId === taskId && a.userId === userId),
          );
        } else {
          storedAssignees = storedAssignees.filter((a) => a.taskId !== taskId);
        }
        return { affected: 1 };
      }),
    };

    columnRepo = {
      findOne: jest.fn().mockImplementation(async ({ where }) => {
        if (where.id === mockColumnId && where.boardId === mockBoardId) {
          return mockColumn;
        }
        return null;
      }),
    };

    boardRepo = {
      findOne: jest.fn().mockImplementation(async ({ where }) => {
        if (where.id === mockBoardId) return mockBoard;
        return null;
      }),
    };

    workspaceRepo = {
      findOne: jest.fn().mockImplementation(async ({ where }) => {
        if (where.id === mockWorkspaceId) return mockWorkspace;
        return null;
      }),
    };

    userRepo = {
      findOne: jest.fn().mockImplementation(async ({ where }) => {
        const allUsers = [
          mockUserCreator,
          mockUserAssigneeA,
          mockUserAssigneeB,
          mockUserAssigneeC,
          mockUserOutsider,
        ];
        return allUsers.find((u) => u.id === where.id) || null;
      }),
    };

    // Valid workspace members are Creator, AssigneeA, AssigneeB, AssigneeC (Outsider is NOT)
    const validWsMembers = [
      { workspaceId: mockWorkspaceId, userId: mockUserCreator.id },
      { workspaceId: mockWorkspaceId, userId: mockUserAssigneeA.id },
      { workspaceId: mockWorkspaceId, userId: mockUserAssigneeB.id },
      { workspaceId: mockWorkspaceId, userId: mockUserAssigneeC.id },
    ];

    workspaceMemberRepo = {
      findOne: jest.fn().mockImplementation(async ({ where }) => {
        return (
          validWsMembers.find(
            (m) => m.workspaceId === where.workspaceId && m.userId === where.userId,
          ) || null
        );
      }),
      find: jest.fn().mockImplementation(async ({ where }) => {
        const requestedIds: string[] =
          where.userId?._value || (Array.isArray(where.userId) ? where.userId : []);
        return validWsMembers.filter(
          (m) =>
            m.workspaceId === where.workspaceId &&
            requestedIds.includes(m.userId),
        );
      }),
    };

    activityLogRepo = {
      create: jest.fn().mockImplementation((dto) => dto),
      save: jest.fn().mockImplementation(async (a) => a),
    };

    notificationsService = {
      create: jest.fn().mockImplementation(async (payload) => ({
        id: `notif-${payload.userId}-${Date.now()}`,
        ...payload,
        createdAt: new Date(),
      })),
    };

    boardGateway = {
      broadcastTaskCreated: jest.fn(),
      broadcastTaskUpdated: jest.fn(),
      broadcastTaskMoved: jest.fn(),
      broadcastTaskDeleted: jest.fn(),
      broadcastNotification: jest.fn(),
    };

    dataSource = {
      transaction: jest.fn().mockImplementation(async (cb) => {
        const mockManager = {
          findOne: jest.fn().mockImplementation(async (entityTarget, options) => {
            if (entityTarget === TaskEntity) {
              return taskRepo.findOne(options);
            }
            if (entityTarget === ColumnEntity) {
              return columnRepo.findOne(options);
            }
            return null;
          }),
          find: jest.fn().mockImplementation(async (entityTarget, options) => {
            if (entityTarget === TaskEntity) {
              return Object.values(storedTasks).sort(
                (a: any, b: any) => a.position - b.position,
              );
            }
            return [];
          }),
          save: jest.fn().mockImplementation(async (entityTargetOrItem, maybeItem) => {
            const item = maybeItem !== undefined ? maybeItem : entityTargetOrItem;
            if (Array.isArray(item)) {
              return assigneeRepo.save(item);
            }
            if (item && 'action' in item) {
              return activityLogRepo.save(item);
            }
            return taskRepo.save(item);
          }),
          update: jest.fn().mockImplementation(async (_entityTarget, id, data) => {
            if (storedTasks[id]) {
              storedTasks[id] = { ...storedTasks[id], ...data };
            }
            return { affected: 1 };
          }),
          create: jest.fn().mockImplementation((entityTarget, dto) => {
            if (entityTarget === TaskEntity) return taskRepo.create(dto);
            if (entityTarget === TaskAssigneeEntity) return assigneeRepo.create(dto);
            if (entityTarget === ActivityLogEntity) return activityLogRepo.create(dto);
            return dto;
          }),
        };
        return cb(mockManager);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: getRepositoryToken(TaskEntity), useValue: taskRepo },
        { provide: getRepositoryToken(TaskAssigneeEntity), useValue: assigneeRepo },
        { provide: getRepositoryToken(ColumnEntity), useValue: columnRepo },
        { provide: getRepositoryToken(BoardEntity), useValue: boardRepo },
        { provide: getRepositoryToken(WorkspaceEntity), useValue: workspaceRepo },
        { provide: getRepositoryToken(UserEntity), useValue: userRepo },
        { provide: getRepositoryToken(WorkspaceMemberEntity), useValue: workspaceMemberRepo },
        { provide: getRepositoryToken(ActivityLogEntity), useValue: activityLogRepo },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: BoardGateway, useValue: boardGateway },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
  });

  // --------------------------------------------------------------------------
  // Scenario 1: Assign one member
  // --------------------------------------------------------------------------
  it('Scenario 1: should successfully assign a single member to a task and notify them', async () => {
    const created = await service.create(mockUserCreator.id, {
      boardId: mockBoardId,
      columnId: mockColumnId,
      title: 'Task Single Assignee',
      assigneeIds: [mockUserAssigneeA.id],
    });

    expect(created.assignees).toHaveLength(1);
    expect(created.assignees[0].userId).toBe(mockUserAssigneeA.id);

    // Verify TASK_ASSIGNED notification created and broadcast
    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: mockUserAssigneeA.id,
        actorId: mockUserCreator.id,
        type: NotificationType.TASK_ASSIGNED,
        title: expect.stringContaining('Task Single Assignee'),
      }),
    );
    expect(boardGateway.broadcastNotification).toHaveBeenCalledWith(
      mockUserAssigneeA.id,
      expect.anything(),
    );
  });

  // --------------------------------------------------------------------------
  // Scenario 2: Assign multiple members
  // --------------------------------------------------------------------------
  it('Scenario 2: should successfully assign multiple members to a task and notify all newly assigned', async () => {
    const created = await service.create(mockUserCreator.id, {
      boardId: mockBoardId,
      columnId: mockColumnId,
      title: 'Task Multiple Assignees',
      assigneeIds: [mockUserAssigneeA.id, mockUserAssigneeB.id],
    });

    expect(created.assignees).toHaveLength(2);
    const assignedUserIds = created.assignees.map((a: any) => a.userId);
    expect(assignedUserIds).toContain(mockUserAssigneeA.id);
    expect(assignedUserIds).toContain(mockUserAssigneeB.id);

    // Both users should receive individual notifications
    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: mockUserAssigneeA.id,
        type: NotificationType.TASK_ASSIGNED,
      }),
    );
    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: mockUserAssigneeB.id,
        type: NotificationType.TASK_ASSIGNED,
      }),
    );
    expect(boardGateway.broadcastNotification).toHaveBeenCalledTimes(2);
  });

  // --------------------------------------------------------------------------
  // Scenario 3: Remove one assignee
  // --------------------------------------------------------------------------
  it('Scenario 3: should remove one assignee while preserving the remaining assignees', async () => {
    // Initial assignees: [AssigneeA, AssigneeB]
    const originalDateA = new Date('2026-11-10T10:00:00Z');
    const originalDateB = new Date('2026-11-10T10:00:00Z');
    storedAssignees = [
      { taskId: mockTaskId, userId: mockUserAssigneeA.id, assignedAt: originalDateA } as any,
      { taskId: mockTaskId, userId: mockUserAssigneeB.id, assignedAt: originalDateB } as any,
    ];

    // Remove AssigneeB by passing [AssigneeA]
    const updated = await service.update(mockTaskId, mockUserCreator.id, {
      assigneeIds: [mockUserAssigneeA.id],
    });

    expect(updated.assignees).toHaveLength(1);
    expect(updated.assignees[0].userId).toBe(mockUserAssigneeA.id);

    // Preserves original assignedAt for untouched assignee
    expect(updated.assignees[0].assignedAt).toEqual(originalDateA);

    // No new assignment notifications should be sent
    expect(notificationsService.create).not.toHaveBeenCalled();
  });

  // --------------------------------------------------------------------------
  // Scenario 4: Remove all assignees
  // --------------------------------------------------------------------------
  it('Scenario 4: should successfully unassign all members when empty array is passed', async () => {
    storedAssignees = [
      { taskId: mockTaskId, userId: mockUserAssigneeA.id, assignedAt: new Date() } as any,
      { taskId: mockTaskId, userId: mockUserAssigneeB.id, assignedAt: new Date() } as any,
    ];

    const updated = await service.update(mockTaskId, mockUserCreator.id, {
      assigneeIds: [],
    });

    expect(updated.assignees).toHaveLength(0);
    expect(storedAssignees.filter((a) => a.taskId === mockTaskId)).toHaveLength(0);
    expect(notificationsService.create).not.toHaveBeenCalled();
  });

  // --------------------------------------------------------------------------
  // Scenario 5: Assign the same member twice (Prevent duplicate assignments)
  // --------------------------------------------------------------------------
  it('Scenario 5: should deduplicate duplicate member IDs and prevent duplicate entries', async () => {
    const created = await service.create(mockUserCreator.id, {
      boardId: mockBoardId,
      columnId: mockColumnId,
      title: 'Deduplicated Task',
      assigneeIds: [mockUserAssigneeA.id, mockUserAssigneeA.id, mockUserAssigneeB.id, mockUserAssigneeB.id],
    });

    expect(created.assignees).toHaveLength(2);
    const assignedUserIds = created.assignees.map((a: any) => a.userId);
    expect(assignedUserIds).toEqual([mockUserAssigneeA.id, mockUserAssigneeB.id]);
    expect(notificationsService.create).toHaveBeenCalledTimes(2);
  });

  // --------------------------------------------------------------------------
  // Scenario 6: Assign a member from another workspace (Forbidden)
  // --------------------------------------------------------------------------
  it('Scenario 6: should throw BadRequestException if any assignee does not belong to the workspace', async () => {
    await expect(
      service.create(mockUserCreator.id, {
        boardId: mockBoardId,
        columnId: mockColumnId,
        title: 'Task with Outsider',
        assigneeIds: [mockUserAssigneeA.id, mockUserOutsider.id],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.update(mockTaskId, mockUserCreator.id, {
        assigneeIds: [mockUserOutsider.id],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  // --------------------------------------------------------------------------
  // Scenario 7: Update existing task assignments (Selective diff & notifications)
  // --------------------------------------------------------------------------
  it('Scenario 7: should selectively add and remove assignees without re-notifying existing members', async () => {
    const dateA = new Date('2026-11-01T00:00:00Z');
    const dateB = new Date('2026-11-01T00:00:00Z');
    storedAssignees = [
      { taskId: mockTaskId, userId: mockUserAssigneeA.id, assignedAt: dateA } as any,
      { taskId: mockTaskId, userId: mockUserAssigneeB.id, assignedAt: dateB } as any,
    ];

    // Current: [A, B]. Next: [B, C].
    // Expected: A is removed, B is retained with original assignedAt, C is added and notified.
    const updated = await service.update(mockTaskId, mockUserCreator.id, {
      assigneeIds: [mockUserAssigneeB.id, mockUserAssigneeC.id],
    });

    expect(updated.assignees).toHaveLength(2);
    const userIds = updated.assignees.map((a: any) => a.userId);
    expect(userIds).toContain(mockUserAssigneeB.id);
    expect(userIds).toContain(mockUserAssigneeC.id);
    expect(userIds).not.toContain(mockUserAssigneeA.id);

    // Retained assignee B preserves their original assignedAt
    const assigneeB = updated.assignees.find((a: any) => a.userId === mockUserAssigneeB.id);
    expect(assigneeB?.assignedAt).toEqual(dateB);

    // ONLY User C is newly assigned -> ONLY User C gets notified
    expect(notificationsService.create).toHaveBeenCalledTimes(1);
    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: mockUserAssigneeC.id,
        type: NotificationType.TASK_ASSIGNED,
      }),
    );
    expect(boardGateway.broadcastNotification).toHaveBeenCalledWith(
      mockUserAssigneeC.id,
      expect.anything(),
    );
  });

  // --------------------------------------------------------------------------
  // Scenario 8: Delete a task
  // --------------------------------------------------------------------------
  it('Scenario 8: should delete task and broadcast task:deleted', async () => {
    storedAssignees = [
      { taskId: mockTaskId, userId: mockUserAssigneeA.id, assignedAt: new Date() } as any,
    ];

    await service.delete(mockTaskId, mockUserCreator.id);

    expect(storedTasks[mockTaskId]).toBeUndefined();
    expect(boardGateway.broadcastTaskDeleted).toHaveBeenCalledWith(
      mockBoardId,
      { taskId: mockTaskId, columnId: mockColumnId },
    );
  });

  // --------------------------------------------------------------------------
  // Scenario 9: Remove a member from workspace (Integration validation)
  // --------------------------------------------------------------------------
  it('Scenario 9: when an assignee is removed from workspace, membership check rejects subsequent assignment', async () => {
    // If AssigneeA is no longer a workspace member
    workspaceMemberRepo.find.mockResolvedValueOnce([]);

    await expect(
      service.update(mockTaskId, mockUserCreator.id, {
        assigneeIds: [mockUserAssigneeA.id],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  // --------------------------------------------------------------------------
  // Scenario 10: Concurrent assignment updates (OCC conflict handling)
  // --------------------------------------------------------------------------
  it('Scenario 10: should throw ConflictException if concurrent update changes task version', async () => {
    storedTasks[mockTaskId].version = 5;

    // Client passes stale version = 4
    await expect(
      service.update(mockTaskId, mockUserCreator.id, {
        assigneeIds: [mockUserAssigneeA.id],
        version: 4,
      }),
    ).rejects.toThrow(ConflictException);

    // Verify no assignees were altered
    expect(assigneeRepo.save).not.toHaveBeenCalled();
    expect(assigneeRepo.delete).not.toHaveBeenCalled();
  });

  // --------------------------------------------------------------------------
  // Scenario 11: move() — successful cross-column move
  // --------------------------------------------------------------------------
  it('Scenario 11: move() should move task to a new column and broadcast task:moved', async () => {
    const targetColumnId = 'col-done-id';

    // Register target column in mock
    columnRepo.findOne.mockImplementationOnce(async ({ where }: any) => {
      if (where.id === targetColumnId) {
        return { id: targetColumnId, boardId: mockBoardId, title: 'Done', position: 2000 };
      }
      return null;
    });

    storedTasks[mockTaskId].version = 1;

    const moved = await service.move(mockTaskId, mockUserCreator.id, {
      targetColumnId,
      prevPosition: undefined,
      nextPosition: undefined,
      expectedVersion: 1,
    });

    // Task is now in the target column
    expect(moved.columnId).toBe(targetColumnId);
    // Position defaults to FRACTIONAL_INDEX_SPACING = 1000 for empty column
    expect(moved.position).toBe(1000);
    // WebSocket broadcast fires after commit
    expect(boardGateway.broadcastTaskMoved).toHaveBeenCalledWith(
      mockBoardId,
      expect.objectContaining({
        taskId: mockTaskId,
        sourceColumnId: mockColumnId,
        targetColumnId,
      }),
    );
  });

  // --------------------------------------------------------------------------
  // Scenario 12: move() — OCC conflict (stale expectedVersion)
  // --------------------------------------------------------------------------
  it('Scenario 12: move() should throw ConflictException when expectedVersion is stale', async () => {
    storedTasks[mockTaskId].version = 3;

    // Client thinks version is still 2
    await expect(
      service.move(mockTaskId, mockUserCreator.id, {
        targetColumnId: mockColumnId,
        prevPosition: undefined,
        nextPosition: undefined,
        expectedVersion: 2,
      }),
    ).rejects.toThrow(ConflictException);

    // Task must NOT have been moved — column unchanged
    expect(storedTasks[mockTaskId].columnId).toBe(mockColumnId);
    // No broadcast should have fired
    expect(boardGateway.broadcastTaskMoved).not.toHaveBeenCalled();
  });

  // --------------------------------------------------------------------------
  // Scenario 13: move() — fractional position between two existing tasks
  // --------------------------------------------------------------------------
  it('Scenario 13: move() should insert task at correct midpoint between prevPosition and nextPosition', async () => {
    storedTasks[mockTaskId].version = 1;

    const moved = await service.move(mockTaskId, mockUserCreator.id, {
      targetColumnId: mockColumnId,
      prevPosition: 1000,
      nextPosition: 3000,
      expectedVersion: 1,
    });

    // Midpoint of 1000 and 3000
    expect(moved.position).toBe(2000);
  });

  // --------------------------------------------------------------------------
  // Scenario 14: move() — forbidden access from outsider
  // --------------------------------------------------------------------------
  it('Scenario 14: move() should throw ForbiddenException for user outside the workspace', async () => {
    // Outsider has no workspace membership
    workspaceMemberRepo.findOne.mockResolvedValueOnce(null);

    await expect(
      service.move(mockTaskId, mockUserOutsider.id, {
        targetColumnId: mockColumnId,
        prevPosition: undefined,
        nextPosition: undefined,
        expectedVersion: 1,
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(boardGateway.broadcastTaskMoved).not.toHaveBeenCalled();
  });
});
