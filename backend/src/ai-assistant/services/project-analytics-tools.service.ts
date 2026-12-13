import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { BoardEntity } from '../../boards/entities/board.entity';
import { ColumnEntity } from '../../columns/entities/column.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { ActivityLogEntity } from '../../activity-logs/entities/activity-log.entity';
import { CommentEntity } from '../../comments/entities/comment.entity';
import { ReportsService } from '../../reports/reports.service';
import { RedisService } from '../../redis/redis.service';
import {
  isCompletedColumnTitle,
  isPendingColumnTitle,
} from '../../common/utils/column-status.util';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import { TaskPriority } from '../../shared/enums/task-priority.enum';
import { AiExecutionContext } from '../interfaces/ai-assistant.interface';

const DUMMY_UUID = '00000000-0000-0000-0000-000000000000';

@Injectable()
export class ProjectAnalyticsToolsService {
  private readonly logger = new Logger(ProjectAnalyticsToolsService.name);

  constructor(
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo: Repository<WorkspaceEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    @InjectRepository(ColumnEntity)
    private readonly columnRepo: Repository<ColumnEntity>,
    @InjectRepository(TaskEntity)
    private readonly taskRepo: Repository<TaskEntity>,
    @InjectRepository(ActivityLogEntity)
    private readonly activityRepo: Repository<ActivityLogEntity>,
    @InjectRepository(CommentEntity)
    private readonly commentRepo: Repository<CommentEntity>,
    private readonly reportsService: ReportsService,
    private readonly redisService: RedisService,
  ) {}

  async getWorkspaceOverview(ctx: AiExecutionContext) {
    const workspaceId = this.requireWorkspace(ctx);
    const cacheKey = `ai:overview:v1:${workspaceId}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        // Ignore corrupt cache
      }
    }

    const [workspace, members, boards, columns] = await Promise.all([
      this.workspaceRepo.findOne({ where: { id: workspaceId } }),
      this.memberRepo.find({
        where: { workspaceId },
        relations: ['user'],
        order: { joinedAt: 'ASC' },
      }),
      this.boardRepo.find({
        where: { workspaceId, isArchived: false },
        order: { createdAt: 'ASC' },
      }),
      this.columnRepo
        .createQueryBuilder('c')
        .innerJoin(BoardEntity, 'b', 'b.id = c.board_id')
        .select([
          'c.id AS id',
          'c.board_id AS "boardId"',
          'c.title AS title',
          'c.position AS position',
        ])
        .where('b.workspace_id = :workspaceId', { workspaceId })
        .andWhere('b.is_archived = false')
        .andWhere('c.is_archived = false')
        .orderBy('c.position', 'ASC')
        .getRawMany<{ id: string; boardId: string; title: string; position: number }>(),
    ]);

    const { completedIds, pendingIds, inProgressIds } =
      this.classifyColumns(columns);
    const completedParam = completedIds.length > 0 ? completedIds : [DUMMY_UUID];
    const now = new Date();

    const [totalActive, completedCount, overdueCount] = await Promise.all([
      this.taskRepo
        .createQueryBuilder('t')
        .innerJoin(BoardEntity, 'b', 'b.id = t.board_id')
        .where('b.workspace_id = :workspaceId', { workspaceId })
        .andWhere('b.is_archived = false')
        .andWhere('t.is_archived = false')
        .getCount(),
      this.taskRepo
        .createQueryBuilder('t')
        .innerJoin(BoardEntity, 'b', 'b.id = t.board_id')
        .where('b.workspace_id = :workspaceId', { workspaceId })
        .andWhere('b.is_archived = false')
        .andWhere('t.is_archived = false')
        .andWhere(
          '(t.completed_at IS NOT NULL OR t.column_id IN (:...completedParam))',
          { completedParam },
        )
        .getCount(),
      this.taskRepo
        .createQueryBuilder('t')
        .innerJoin(BoardEntity, 'b', 'b.id = t.board_id')
        .where('b.workspace_id = :workspaceId', { workspaceId })
        .andWhere('b.is_archived = false')
        .andWhere('t.is_archived = false')
        .andWhere('t.completed_at IS NULL')
        .andWhere('t.column_id NOT IN (:...completedParam)', { completedParam })
        .andWhere('t.due_date IS NOT NULL')
        .andWhere('t.due_date < :now', { now })
        .getCount(),
    ]);

    const columnsByBoard = new Map<
      string,
      Array<{ id: string; title: string; category: string }>
    >();
    for (const c of columns) {
      const list = columnsByBoard.get(c.boardId) || [];
      const category = completedIds.includes(c.id)
        ? 'COMPLETED'
        : pendingIds.includes(c.id)
          ? 'PENDING'
          : inProgressIds.includes(c.id)
            ? 'IN_PROGRESS'
            : 'OPEN';
      list.push({ id: c.id, title: c.title, category });
      columnsByBoard.set(c.boardId, list);
    }

    const result = {
      workspace: {
        id: workspaceId,
        name: workspace?.name || ctx.workspaceName || 'Workspace',
        description: workspace?.description || null,
      },
      summaryCounts: {
        boardsCount: boards.length,
        membersCount: members.length,
        totalActiveTasks: totalActive,
        completedTasks: completedCount,
        openTasks: Math.max(0, totalActive - completedCount),
        overdueTasks: overdueCount,
      },
      boards: boards.map((b) => ({
        id: b.id,
        title: b.title,
        description: b.description,
        columns: columnsByBoard.get(b.id) || [],
      })),
      members: members.map((m) => ({
        userId: m.userId,
        name: m.user?.name || 'Member',
        email: m.user?.email || null,
        role: m.role,
      })),
    };

    await this.redisService.set(cacheKey, JSON.stringify(result), 60);
    return result;
  }

  async queryTasks(
    ctx: AiExecutionContext,
    args: {
      search?: string;
      boardId?: string;
      columnId?: string;
      assigneeQuery?: string;
      statusFilter?: 'all' | 'open' | 'completed' | 'overdue' | 'pending' | 'in_progress';
      priority?: TaskPriority;
      completedPeriod?: 'today' | 'this_week' | 'this_month';
      limit?: number;
    },
  ) {
    const workspaceId = this.requireWorkspace(ctx);
    const limit = Math.min(Math.max(args.limit ?? 25, 1), 40);

    const columns = await this.getActiveColumns(workspaceId, args.boardId);
    const { completedIds, pendingIds, inProgressIds } =
      this.classifyColumns(columns);
    const completedParam = completedIds.length > 0 ? completedIds : [DUMMY_UUID];
    const pendingParam = pendingIds.length > 0 ? pendingIds : [DUMMY_UUID];
    const inProgressParam =
      inProgressIds.length > 0 ? inProgressIds : [DUMMY_UUID];

    const qb = this.taskRepo
      .createQueryBuilder('t')
      .innerJoinAndSelect('t.board', 'board')
      .leftJoinAndSelect('t.column', 'column')
      .leftJoinAndSelect('t.assignees', 'assignees')
      .leftJoinAndSelect('assignees.user', 'assigneeUser')
      .where('board.workspace_id = :workspaceId', { workspaceId })
      .andWhere('board.is_archived = false')
      .andWhere('t.is_archived = false');

    if (args.boardId) {
      qb.andWhere('board.id = :boardId', { boardId: args.boardId });
    }
    if (args.columnId) {
      qb.andWhere('t.column_id = :columnId', { columnId: args.columnId });
    }
    if (args.priority) {
      qb.andWhere('t.priority = :priority', { priority: args.priority });
    }
    if (args.search?.trim()) {
      qb.andWhere('(t.title ILIKE :q OR COALESCE(t.description, \'\') ILIKE :q)', {
        q: `%${args.search.trim()}%`,
      });
    }

    if (args.assigneeQuery?.trim()) {
      const q = args.assigneeQuery.trim();
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          q,
        );
      if (isUuid) {
        qb.andWhere(
          'EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.user_id = :assigneeId)',
          { assigneeId: q },
        );
      } else {
        qb.andWhere(
          'EXISTS (SELECT 1 FROM task_assignees ta INNER JOIN users u ON u.id = ta.user_id WHERE ta.task_id = t.id AND (u.name ILIKE :aq OR u.email ILIKE :aq))',
          { aq: `%${q}%` },
        );
      }
    }

    const now = new Date();
    switch (args.statusFilter) {
      case 'completed':
        qb.andWhere(
          '(t.completed_at IS NOT NULL OR t.column_id IN (:...completedParam))',
          { completedParam },
        );
        break;
      case 'overdue':
        qb.andWhere('t.completed_at IS NULL')
          .andWhere('t.column_id NOT IN (:...completedParam)', { completedParam })
          .andWhere('t.due_date IS NOT NULL')
          .andWhere('t.due_date < :now', { now });
        break;
      case 'pending':
        qb.andWhere('t.completed_at IS NULL').andWhere(
          't.column_id IN (:...pendingParam)',
          { pendingParam },
        );
        break;
      case 'in_progress':
        qb.andWhere('t.completed_at IS NULL').andWhere(
          't.column_id IN (:...inProgressParam)',
          { inProgressParam },
        );
        break;
      case 'open':
        qb.andWhere('t.completed_at IS NULL').andWhere(
          't.column_id NOT IN (:...completedParam)',
          { completedParam },
        );
        break;
      default:
        break;
    }

    if (args.completedPeriod) {
      const start = this.getPeriodStart(args.completedPeriod);
      qb.andWhere('t.completed_at IS NOT NULL').andWhere(
        't.completed_at >= :periodStart',
        { periodStart: start },
      );
    }

    const totalMatching = await qb.getCount();
    const tasks = await qb
      .orderBy('t.dueDate', 'ASC', 'NULLS LAST')
      .addOrderBy('t.updatedAt', 'DESC')
      .take(limit)
      .getMany();

    return {
      totalMatching,
      returnedCount: tasks.length,
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        descriptionExcerpt: t.description ? t.description.slice(0, 180) : null,
        boardId: t.boardId,
        boardTitle: t.board?.title || null,
        columnId: t.columnId,
        columnTitle: t.column?.title || null,
        priority: t.priority,
        dueDate: t.dueDate ? t.dueDate.toISOString() : null,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        isOverdue: Boolean(
          t.dueDate &&
            t.dueDate < now &&
            !t.completedAt &&
            !completedIds.includes(t.columnId),
        ),
        version: t.version,
        assignees: (t.assignees || []).map((a) => ({
          userId: a.userId,
          name: a.user?.name || 'Member',
        })),
      })),
    };
  }

  async getTeamWorkload(
    ctx: AiExecutionContext,
    args: { boardId?: string },
  ) {
    const workspaceId = this.requireWorkspace(ctx);
    const [members, columns] = await Promise.all([
      this.memberRepo.find({
        where: { workspaceId },
        relations: ['user'],
      }),
      this.getActiveColumns(workspaceId, args.boardId),
    ]);

    const { completedIds, pendingIds, inProgressIds } =
      this.classifyColumns(columns);
    const completedSet = new Set(completedIds);
    const pendingSet = new Set(pendingIds);
    const inProgressSet = new Set(inProgressIds);

    const qb = this.taskRepo
      .createQueryBuilder('t')
      .innerJoin('t.board', 'board')
      .leftJoinAndSelect('t.assignees', 'assignees')
      .where('board.workspace_id = :workspaceId', { workspaceId })
      .andWhere('board.is_archived = false')
      .andWhere('t.is_archived = false');

    if (args.boardId) {
      qb.andWhere('board.id = :boardId', { boardId: args.boardId });
    }

    const tasks = await qb.getMany();
    const now = new Date();
    const weekStart = this.getPeriodStart('this_week');

    const statsByUser = new Map<
      string,
      {
        pendingTasks: number;
        inProgressTasks: number;
        overdueTasks: number;
        completedTotal: number;
        completedThisWeek: number;
        samplePendingTitles: string[];
      }
    >();

    for (const m of members) {
      statsByUser.set(m.userId, {
        pendingTasks: 0,
        inProgressTasks: 0,
        overdueTasks: 0,
        completedTotal: 0,
        completedThisWeek: 0,
        samplePendingTitles: [],
      });
    }

    let unassignedOpenCount = 0;

    for (const t of tasks) {
      const isCompleted =
        Boolean(t.completedAt) || completedSet.has(t.columnId);
      const isPending = !isCompleted && pendingSet.has(t.columnId);
      const isInProgress = !isCompleted && inProgressSet.has(t.columnId);
      const isOverdue = !isCompleted && Boolean(t.dueDate && t.dueDate < now);

      const assignees = t.assignees || [];
      if (assignees.length === 0) {
        if (!isCompleted) unassignedOpenCount += 1;
        continue;
      }

      for (const a of assignees) {
        const entry = statsByUser.get(a.userId);
        if (!entry) continue;

        if (isCompleted) {
          entry.completedTotal += 1;
          if (t.completedAt && t.completedAt >= weekStart) {
            entry.completedThisWeek += 1;
          }
        } else {
          if (isInProgress) {
            entry.inProgressTasks += 1;
          } else if (isPending || true) {
            entry.pendingTasks += 1;
            if (entry.samplePendingTitles.length < 5) {
              entry.samplePendingTitles.push(t.title);
            }
          }
          if (isOverdue) {
            entry.overdueTasks += 1;
          }
        }
      }
    }

    const memberStats = members
      .map((m) => {
        const s = statsByUser.get(m.userId)!;
        return {
          userId: m.userId,
          name: m.user?.name || 'Member',
          role: m.role,
          pendingTasks: s.pendingTasks,
          inProgressTasks: s.inProgressTasks,
          totalOpenTasks: s.pendingTasks + s.inProgressTasks,
          overdueTasks: s.overdueTasks,
          completedThisWeek: s.completedThisWeek,
          completedTotal: s.completedTotal,
          samplePendingTitles: s.samplePendingTitles,
        };
      })
      .sort(
        (a, b) =>
          b.totalOpenTasks - a.totalOpenTasks ||
          b.pendingTasks - a.pendingTasks ||
          b.overdueTasks - a.overdueTasks,
      );

    return {
      workspaceId,
      boardId: args.boardId || null,
      unassignedOpenCount,
      members: memberStats,
    };
  }

  async getWorkspaceActivity(
    ctx: AiExecutionContext,
    args: { days?: number; boardId?: string; limit?: number },
  ) {
    const workspaceId = this.requireWorkspace(ctx);
    const days = Math.min(Math.max(args.days ?? 7, 1), 30);
    const limit = Math.min(Math.max(args.limit ?? 30, 1), 50);
    const since = new Date(Date.now() - days * 86400000);

    const activityQb = this.activityRepo
      .createQueryBuilder('al')
      .leftJoinAndSelect('al.user', 'user')
      .leftJoinAndSelect('al.task', 'task')
      .leftJoinAndSelect('al.board', 'board')
      .where(
        args.boardId
          ? 'al.board_id = :boardId'
          : '(al.workspace_id = :workspaceId OR board.workspace_id = :workspaceId)',
        args.boardId ? { boardId: args.boardId } : { workspaceId },
      )
      .andWhere('al.created_at >= :since', { since })
      .orderBy('al.createdAt', 'DESC')
      .take(limit);

    const commentsQb = this.commentRepo
      .createQueryBuilder('c')
      .innerJoinAndSelect('c.task', 'task')
      .innerJoinAndSelect('task.board', 'board')
      .leftJoinAndSelect('c.author', 'author')
      .where('board.workspace_id = :workspaceId', { workspaceId })
      .andWhere('board.is_archived = false')
      .andWhere('task.is_archived = false')
      .andWhere('c.created_at >= :since', { since })
      .orderBy('c.createdAt', 'DESC')
      .take(15);

    if (args.boardId) {
      commentsQb.andWhere('board.id = :boardId', { boardId: args.boardId });
    }

    const [activities, comments] = await Promise.all([
      activityQb.getMany(),
      commentsQb.getMany(),
    ]);

    return {
      since: since.toISOString(),
      activityCount: activities.length,
      activities: activities.map((a) => ({
        action: a.action,
        actor: a.user?.name || 'Team Member',
        boardTitle: a.board?.title || null,
        taskTitle: a.task?.title || a.metadata?.title || null,
        createdAt: a.createdAt.toISOString(),
      })),
      recentComments: comments.map((c) => ({
        author: c.author?.name || 'Team Member',
        taskTitle: c.task?.title || 'Task',
        excerpt: c.content.slice(0, 160),
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }

  async generateProjectReport(
    ctx: AiExecutionContext,
    args: {
      period?: ReportPeriodType;
      boardId?: string;
      referenceDate?: string;
      startDate?: string;
      endDate?: string;
    },
  ) {
    const workspaceId = this.requireWorkspace(ctx);
    const report = await this.reportsService.getReport(workspaceId, {
      period: args.period ?? ReportPeriodType.WEEKLY,
      boardId: args.boardId,
      referenceDate: args.referenceDate,
      startDate: args.startDate,
      endDate: args.endDate,
    });

    return {
      workspace: report.workspace,
      period: report.period,
      taskStatistics: {
        ...report.taskStatistics,
        memberTaskCounts: report.taskStatistics.memberTaskCounts.slice(0, 20),
      },
      productivityAnalytics: {
        completionPercentage: report.productivityAnalytics.completionPercentage,
        createdInPeriod: report.productivityAnalytics.createdInPeriod,
        completedInPeriod: report.productivityAnalytics.completedInPeriod,
        completedOnTimeTasks: report.productivityAnalytics.completedOnTimeTasks,
        completedLateTasks: report.productivityAnalytics.completedLateTasks,
        createdVsCompletedRatio:
          report.productivityAnalytics.createdVsCompletedRatio,
        carriedForwardTasksCount:
          report.productivityAnalytics.carriedForwardTasksCount,
        averageCompletionTimeHours:
          report.productivityAnalytics.averageCompletionTimeHours,
      },
      activitySummary: {
        totalActivitiesCount: report.activitySummary.totalActivitiesCount,
        tasksCreatedCount: report.activitySummary.tasksCreatedCount,
        tasksMovedCount: report.activitySummary.tasksMovedCount,
        assignmentsCount: report.activitySummary.assignmentsCount,
        commentsCount: report.activitySummary.commentsCount,
        completedTransitionsCount:
          report.activitySummary.completedTransitionsCount,
        reopenedTasksCount: report.activitySummary.reopenedTasksCount,
      },
      observations: report.observations,
    };
  }

  private requireWorkspace(ctx: AiExecutionContext): string {
    if (!ctx.workspaceId) {
      throw new Error(
        'No workspace is selected for this conversation. Ask the user to select a workspace first.',
      );
    }
    return ctx.workspaceId;
  }

  private async getActiveColumns(workspaceId: string, boardId?: string) {
    const qb = this.columnRepo
      .createQueryBuilder('c')
      .innerJoin(BoardEntity, 'b', 'b.id = c.board_id')
      .select([
        'c.id AS id',
        'c.board_id AS "boardId"',
        'c.title AS title',
        'c.position AS position',
      ])
      .where('b.workspace_id = :workspaceId', { workspaceId })
      .andWhere('b.is_archived = false')
      .andWhere('c.is_archived = false');

    if (boardId) {
      qb.andWhere('b.id = :boardId', { boardId });
    }

    return qb
      .orderBy('c.position', 'ASC')
      .getRawMany<{ id: string; boardId: string; title: string; position: number }>();
  }

  private classifyColumns(
    columns: Array<{ id: string; boardId: string; title: string; position: number }>,
  ) {
    const completedIds: string[] = [];
    const pendingIds: string[] = [];
    const inProgressIds: string[] = [];

    for (const col of columns) {
      if (isCompletedColumnTitle(col.title)) {
        completedIds.push(col.id);
      } else if (isPendingColumnTitle(col.title)) {
        pendingIds.push(col.id);
      } else {
        inProgressIds.push(col.id);
      }
    }

    return { completedIds, pendingIds, inProgressIds };
  }

  private getPeriodStart(period: 'today' | 'this_week' | 'this_month'): Date {
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    if (period === 'this_week') {
      const day = start.getDay();
      const diff = day === 0 ? 6 : day - 1;
      start.setDate(start.getDate() - diff);
    } else if (period === 'this_month') {
      start.setDate(1);
    }
    return start;
  }
}
