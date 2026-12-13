import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { TaskEntity } from '../tasks/entities/task.entity';
import { BoardMemberEntity } from '../boards/entities/board-member.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { NotificationType } from '../shared/enums/notification-type.enum';
import { NotificationsService } from './notifications.service';
import { NotificationMetadata } from './entities/notification.entity';
import { BoardGateway } from '../websocket/board.gateway';
import { getTimeZoneDayBounds, normalizeTimeZone } from './utils/timezone.util';

const COMPLETED_COLUMN_TITLES = new Set([
  'done',
  'completed',
  'complete',
  'finished',
  'closed',
]);

export interface TaskDueDateResult {
  taskId: string;
  skipped: boolean;
  skipReason?: string;
  scenario?: 'ASSIGNED' | 'UNASSIGNED';
  recipientIds: string[];
  notificationsCreated: number;
  duplicatesSkipped: number;
}

export interface DueDateRunSummary {
  dateKey: string;
  timeZone: string;
  tasksChecked: number;
  tasksSkipped: number;
  notificationsCreated: number;
  duplicatesSkipped: number;
  results: TaskDueDateResult[];
}

/**
 * Determines if a Kanban column represents a completed state.
 */
export function isCompletedColumnTitle(title?: string | null): boolean {
  if (!title) return false;
  const normalized = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return COMPLETED_COLUMN_TITLES.has(normalized);
}

/**
 * Determines whether a task should be treated as completed/inactive
 * and therefore excluded from due-date notifications.
 */
export function isTaskCompleted(
  task: Pick<TaskEntity, 'isArchived'> & {
    board?: { isArchived?: boolean } | null;
    column?: { isArchived?: boolean; title?: string | null } | null;
  },
): boolean {
  if (task.isArchived) return true;
  if (task.board?.isArchived) return true;
  if (task.column?.isArchived) return true;
  if (isCompletedColumnTitle(task.column?.title)) return true;
  return false;
}

export function buildDueDateDedupeKey(taskId: string, dateKey: string): string {
  return `task_due:${taskId}:${dateKey}`;
}

@Injectable()
export class DueDateNotificationsService {
  private readonly logger = new Logger(DueDateNotificationsService.name);

  constructor(
    @InjectRepository(TaskEntity)
    private readonly taskRepo: Repository<TaskEntity>,
    @InjectRepository(BoardMemberEntity)
    private readonly boardMemberRepo: Repository<BoardMemberEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly workspaceMemberRepo: Repository<WorkspaceMemberEntity>,
    private readonly notificationsService: NotificationsService,
    private readonly boardGateway: BoardGateway,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Returns the configured IANA timezone for due-date calculations.
   */
  getConfiguredTimeZone(): string {
    const rawTz = this.configService.get<string>('timezone', 'UTC');
    return normalizeTimeZone(rawTz);
  }

  /**
   * Resolves all users who currently have access to a board, matching BoardsService permissions:
   * - Explicit board members (board_members)
   * - Workspace members of the board's workspace (workspace_members)
   * Includes the board owner/creator iff they still have board or workspace access.
   */
  async getAuthorizedBoardMemberIds(
    boardId: string,
    workspaceId: string,
  ): Promise<Set<string>> {
    const [boardMembers, workspaceMembers] = await Promise.all([
      this.boardMemberRepo.find({
        where: { boardId },
        select: ['userId'],
      }),
      this.workspaceMemberRepo.find({
        where: { workspaceId },
        select: ['userId'],
      }),
    ]);

    const authorizedIds = new Set<string>();
    for (const bm of boardMembers) {
      if (bm.userId) authorizedIds.add(bm.userId);
    }
    for (const wm of workspaceMembers) {
      if (wm.userId) authorizedIds.add(wm.userId);
    }

    return authorizedIds;
  }

  /**
   * Finds all active tasks whose due date falls on "today" in the configured timezone
   * and dispatches due-date notifications according to Scenario 1 (assigned) and Scenario 2 (unassigned).
   */
  async processDueDateNotifications(
    referenceDate: Date = new Date(),
  ): Promise<DueDateRunSummary> {
    const timeZone = this.getConfiguredTimeZone();
    const { dateKey, startUtc, endUtc } = getTimeZoneDayBounds(
      referenceDate,
      timeZone,
    );

    const tasks = await this.taskRepo
      .createQueryBuilder('task')
      .innerJoinAndSelect('task.board', 'board')
      .innerJoinAndSelect('task.column', 'column')
      .leftJoinAndSelect('task.assignees', 'assignees')
      .where('task.dueDate IS NOT NULL')
      .andWhere('task.dueDate >= :startUtc', { startUtc })
      .andWhere('task.dueDate < :endUtc', { endUtc })
      .andWhere('task.isArchived = false')
      .andWhere('board.isArchived = false')
      .andWhere('column.isArchived = false')
      .getMany();

    const boardMembersCache = new Map<string, Set<string>>();
    const results: TaskDueDateResult[] = [];
    let tasksSkipped = 0;
    let notificationsCreated = 0;
    let duplicatesSkipped = 0;

    for (const task of tasks) {
      const result = await this.processTaskDueDate(
        task,
        dateKey,
        boardMembersCache,
      );
      results.push(result);
      if (result.skipped) {
        tasksSkipped += 1;
      }
      notificationsCreated += result.notificationsCreated;
      duplicatesSkipped += result.duplicatesSkipped;
    }

    this.logger.log(
      `Due-date check [${dateKey} ${timeZone}]: checked=${tasks.length}, skipped=${tasksSkipped}, sent=${notificationsCreated}, duplicates=${duplicatesSkipped}`,
    );

    return {
      dateKey,
      timeZone,
      tasksChecked: tasks.length,
      tasksSkipped,
      notificationsCreated,
      duplicatesSkipped,
      results,
    };
  }

  /**
   * Evaluates a single task for due-date notification dispatch.
   */
  async processTaskDueDate(
    task: TaskEntity,
    dateKey: string,
    boardMembersCache?: Map<string, Set<string>>,
  ): Promise<TaskDueDateResult> {
    if (!task.dueDate || !task.board || !task.column) {
      return {
        taskId: task.id,
        skipped: true,
        skipReason: 'Missing due date, board, or column',
        recipientIds: [],
        notificationsCreated: 0,
        duplicatesSkipped: 0,
      };
    }

    if (isTaskCompleted(task)) {
      return {
        taskId: task.id,
        skipped: true,
        skipReason: 'Task is completed or archived',
        recipientIds: [],
        notificationsCreated: 0,
        duplicatesSkipped: 0,
      };
    }

    let authorizedMemberIds = boardMembersCache?.get(task.boardId);
    if (!authorizedMemberIds) {
      authorizedMemberIds = await this.getAuthorizedBoardMemberIds(
        task.boardId,
        task.board.workspaceId,
      );
      boardMembersCache?.set(task.boardId, authorizedMemberIds);
    }

    const rawAssigneeIds = Array.from(
      new Set((task.assignees || []).map((a) => a.userId).filter(Boolean)),
    );

    const hasAssignees = rawAssigneeIds.length > 0;
    const scenario: 'ASSIGNED' | 'UNASSIGNED' = hasAssignees
      ? 'ASSIGNED'
      : 'UNASSIGNED';

    // Respect board/workspace permissions in both scenarios:
    // - Scenario 1 (assigned): notify ONLY assignees who currently have board access
    // - Scenario 2 (unassigned): notify ALL authorized board members (deduplicated)
    const recipientIds = hasAssignees
      ? rawAssigneeIds.filter((uid) => authorizedMemberIds!.has(uid))
      : Array.from(authorizedMemberIds);

    const dueDateObj =
      task.dueDate instanceof Date ? task.dueDate : new Date(task.dueDate);
    const dueDateIso = dueDateObj.toISOString();
    const link = `/boards/${task.boardId}?taskId=${task.id}`;
    const dedupeKey = buildDueDateDedupeKey(task.id, dateKey);

    const title = hasAssignees
      ? 'Task Due Today'
      : 'Unassigned Task Due Today';
    const message = hasAssignees
      ? `Today is the due date for your task: ${task.title}.`
      : `Today is the due date for an unassigned task: ${task.title} in board ${task.board.title}.`;

    const metadata: NotificationMetadata = {
      taskId: task.id,
      taskTitle: task.title,
      boardId: task.boardId,
      workspaceId: task.board.workspaceId,
      dueDate: dueDateIso,
      dueDateKey: dateKey,
      scenario,
    };

    let notificationsCreated = 0;
    let duplicatesSkipped = 0;

    for (const userId of recipientIds) {
      const { notification, created } =
        await this.notificationsService.createIfNotExists({
          userId,
          actorId: null,
          type: NotificationType.TASK_DUE_TODAY,
          title,
          message,
          link,
          metadata,
          dedupeKey,
        });

      if (created) {
        notificationsCreated += 1;
        this.boardGateway.broadcastNotification(userId, notification);
      } else {
        duplicatesSkipped += 1;
      }
    }

    return {
      taskId: task.id,
      skipped: false,
      scenario,
      recipientIds,
      notificationsCreated,
      duplicatesSkipped,
    };
  }
}
