import {
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository, DataSource } from 'typeorm';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { TaskAssigneeEntity } from '../tasks/entities/task-assignee.entity';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { ReportSnapshotEntity } from './entities/report-snapshot.entity';
import { CreateReportSnapshotDto } from './dto/create-report-snapshot.dto';
import { ActivityAction } from '../shared/enums/activity-action.enum';
import { ReportPeriodType } from '../shared/enums/report-period-type.enum';
import { RedisService } from '../redis/redis.service';
import {
  MemberTaskMetrics,
  ReportActivityItem,
  ReportDataPayload,
  ReportObservation,
  ReportTimeSeriesPoint,
} from './interfaces/report-data.interface';
import {
  resolveReportPeriod,
  ResolvedReportPeriod,
} from './utils/report-period.util';
import {
  isCompletedColumnTitle,
  isPendingColumnTitle,
} from '../common/utils/column-status.util';

const REPORT_SCHEMA_VERSION = 2;
const DUMMY_UUID = '00000000-0000-0000-0000-000000000000';
const ACTIVE_REPORT_CACHE_TTL_SECONDS = 5;

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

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
    @InjectRepository(TaskAssigneeEntity)
    private readonly taskAssigneeRepo: Repository<TaskAssigneeEntity>,
    @InjectRepository(ActivityLogEntity)
    private readonly activityRepo: Repository<ActivityLogEntity>,
    @InjectRepository(ReportSnapshotEntity)
    private readonly snapshotRepo: Repository<ReportSnapshotEntity>,
    private readonly dataSource: DataSource,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  getConfiguredTimeZone(): string {
    return this.configService.get<string>('timezone', 'UTC');
  }

  /**
   * Returns a live-computed report for the requested workspace and period,
   * backed by short-lived Redis caching.
   */
  async getReport(
    workspaceId: string,
    params: {
      period: ReportPeriodType;
      boardId?: string;
      referenceDate?: string;
      startDate?: string;
      endDate?: string;
    },
    options: { forceRefresh?: boolean } = {},
  ): Promise<ReportDataPayload> {
    const timeZone = this.getConfiguredTimeZone();
    const resolved = resolveReportPeriod({
      ...params,
      timeZone,
    });
    const boardId = params.boardId;

    // 1. Check short-lived Redis cache
    const cacheKey = `report:v${REPORT_SCHEMA_VERSION}:${workspaceId}:${boardId || 'all'}:${resolved.type}:${resolved.key}`;
    if (!options.forceRefresh) {
      const cached = await this.redisService.get(cacheKey);
      if (cached) {
        try {
          return JSON.parse(cached) as ReportDataPayload;
        } catch {
          // Ignore malformed cache
        }
      }
    }

    // 2. Calculate report using indexed SQL aggregations
    const report = await this.calculateReport(workspaceId, resolved, boardId);

    await this.redisService.set(
      cacheKey,
      JSON.stringify(report),
      ACTIVE_REPORT_CACHE_TTL_SECONDS,
    );

    return report;
  }

  /**
   * Captures the current report data for the requested workspace/period and stores
   * a point-in-time JSON snapshot in the database.
   */
  async createSnapshot(
    workspaceId: string,
    dto: CreateReportSnapshotDto,
  ): Promise<ReportSnapshotEntity> {
    const reportData = await this.getReport(
      workspaceId,
      {
        period: dto.period,
        boardId: dto.boardId,
        referenceDate: dto.referenceDate,
        startDate: dto.startDate,
        endDate: dto.endDate,
      },
      { forceRefresh: true },
    );

    const snapshot = this.snapshotRepo.create({
      workspaceId,
      boardId: dto.boardId ?? null,
      name: dto.name || null,
      data: reportData,
    });

    return this.snapshotRepo.save(snapshot);
  }

  /**
   * Lists previously saved snapshots for a workspace (optionally filtered by board),
   * returning metadata ordered from newest to oldest.
   */
  async listSnapshots(
    workspaceId: string,
    boardId?: string,
  ): Promise<
    Pick<ReportSnapshotEntity, 'id' | 'workspaceId' | 'boardId' | 'name' | 'createdAt'>[]
  > {
    const where: { workspaceId: string; boardId?: string } = { workspaceId };
    if (boardId) {
      where.boardId = boardId;
    }

    return this.snapshotRepo.find({
      where,
      select: ['id', 'workspaceId', 'boardId', 'name', 'createdAt'],
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Retrieves a single saved snapshot by ID within the workspace, returning the
   * stored JSON report payload as-is without recalculating.
   */
  async getSnapshotById(
    workspaceId: string,
    snapshotId: string,
  ): Promise<ReportSnapshotEntity> {
    const snapshot = await this.snapshotRepo.findOne({
      where: { id: snapshotId, workspaceId },
    });

    if (!snapshot) {
      throw new NotFoundException(`Report snapshot "${snapshotId}" not found`);
    }

    return snapshot;
  }

  /**
   * Core SQL aggregation engine. Uses database-level aggregations and avoids loading
   * full task lists into memory.
   */
  async calculateReport(
    workspaceId: string,
    resolved: ResolvedReportPeriod,
    boardId?: string,
  ): Promise<ReportDataPayload> {
    const workspace = await this.workspaceRepo.findOne({
      where: { id: workspaceId },
    });
    if (!workspace) {
      throw new NotFoundException(`Workspace "${workspaceId}" not found`);
    }

    if (boardId) {
      const board = await this.boardRepo.findOne({
        where: { id: boardId, workspaceId, isArchived: false },
      });
      if (!board) {
        throw new NotFoundException(`Board "${boardId}" not found in this workspace`);
      }
    }

    const now = new Date();
    const overdueCutoff =
      resolved.endDate.getTime() < now.getTime() ? resolved.endDate : now;

    // 1. Classify board columns semantically without modifying column schema
    const columnsQb = this.columnRepo
      .createQueryBuilder('c')
      .innerJoin(BoardEntity, 'b', 'b.id = c.board_id')
      .select(['c.id AS id', 'c.board_id AS "boardId"', 'c.title AS title', 'c.position AS position'])
      .where('b.workspace_id = :workspaceId', { workspaceId })
      .andWhere('b.is_archived = false')
      .andWhere('c.is_archived = false');

    if (boardId) {
      columnsQb.andWhere('b.id = :boardId', { boardId });
    }

    const columns = await columnsQb
      .orderBy('c.boardId', 'ASC')
      .addOrderBy('c.position', 'ASC')
      .getRawMany<{ id: string; boardId: string; title: string; position: number }>();

    const { completedIds, pendingIds, inProgressIds } = this.classifyColumns(columns);
    const completedParam = completedIds.length > 0 ? completedIds : [DUMMY_UUID];
    const pendingParam = pendingIds.length > 0 ? pendingIds : [DUMMY_UUID];
    const inProgressParam = inProgressIds.length > 0 ? inProgressIds : [DUMMY_UUID];

    // 2. Period-Scoped Task Statistics Aggregation (single SQL query)
    // A task belongs to the period if created in [startDate, endDate) OR completed in [startDate, endDate).
    const taskAggQb = this.taskRepo
      .createQueryBuilder('t')
      .innerJoin(BoardEntity, 'b', 'b.id = t.board_id')
      .select(
        `COUNT(DISTINCT CASE WHEN ((t.created_at >= :startDate AND t.created_at < :endDate) OR (t.completed_at IS NOT NULL AND t.completed_at >= :startDate AND t.completed_at < :endDate)) THEN t.id END)`,
        'totalTasks',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.completed_at IS NOT NULL AND t.completed_at >= :startDate AND t.completed_at < :endDate THEN 1 ELSE 0 END), 0)`,
        'completedTasks',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.created_at >= :startDate AND t.created_at < :endDate AND (t.completed_at IS NULL OR t.completed_at >= :endDate) AND t.column_id IN (:...pendingParam) THEN 1 ELSE 0 END), 0)`,
        'pendingTasks',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.created_at >= :startDate AND t.created_at < :endDate AND (t.completed_at IS NULL OR t.completed_at >= :endDate) AND t.column_id IN (:...inProgressParam) THEN 1 ELSE 0 END), 0)`,
        'inProgressTasks',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.due_date IS NOT NULL AND t.due_date >= :startDate AND t.due_date < :overdueCutoff AND (t.completed_at IS NULL OR t.completed_at >= :endDate) THEN 1 ELSE 0 END), 0)`,
        'overdueTasks',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.created_at >= :startDate AND t.created_at < :endDate THEN 1 ELSE 0 END), 0)`,
        'newlyCreatedTasks',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.completed_at IS NOT NULL AND t.completed_at >= :startDate AND t.completed_at < :endDate AND t.due_date IS NOT NULL AND t.completed_at <= t.due_date THEN 1 ELSE 0 END), 0)`,
        'completedOnTimeTasks',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.completed_at IS NOT NULL AND t.completed_at >= :startDate AND t.completed_at < :endDate AND t.due_date IS NOT NULL AND t.completed_at > t.due_date THEN 1 ELSE 0 END), 0)`,
        'completedLateTasks',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.created_at < :startDate AND (t.completed_at IS NULL OR t.completed_at >= :startDate) THEN 1 ELSE 0 END), 0)`,
        'carriedForwardTasksCount',
      )
      .where('b.workspace_id = :workspaceId', { workspaceId })
      .andWhere('b.is_archived = false')
      .andWhere('t.is_archived = false');

    if (boardId) {
      taskAggQb.andWhere('b.id = :boardId', { boardId });
    }

    const taskAgg = await taskAggQb
      .setParameters({
        completedParam,
        pendingParam,
        inProgressParam,
        overdueCutoff,
        startDate: resolved.startDate,
        endDate: resolved.endDate,
      })
      .getRawOne<Record<string, string>>();

    const totalTasks = Number(taskAgg?.totalTasks ?? 0);
    const completedTasks = Number(taskAgg?.completedTasks ?? 0);
    const pendingTasks = Number(taskAgg?.pendingTasks ?? 0);
    const inProgressTasks = Number(taskAgg?.inProgressTasks ?? 0);
    const overdueTasks = Number(taskAgg?.overdueTasks ?? 0);
    const newlyCreatedTasks = Number(taskAgg?.newlyCreatedTasks ?? 0);
    const completedOnTimeTasks = Number(taskAgg?.completedOnTimeTasks ?? 0);
    const completedLateTasks = Number(taskAgg?.completedLateTasks ?? 0);
    const carriedForwardTasksCount = Number(taskAgg?.carriedForwardTasksCount ?? 0);

    // 3. Activity & Transition Aggregations in Period
    const activityAggQb = this.activityRepo
      .createQueryBuilder('al')
      .leftJoin(BoardEntity, 'b', 'b.id = al.board_id')
      .select('COUNT(al.id)', 'totalActivitiesCount')
      .addSelect(
        `COALESCE(SUM(CASE WHEN al.action = :actCreated THEN 1 ELSE 0 END), 0)`,
        'tasksCreatedCount',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN al.action = :actMoved THEN 1 ELSE 0 END), 0)`,
        'tasksMovedCount',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN al.action IN (:...actAssign) THEN 1 ELSE 0 END), 0)`,
        'assignmentsCount',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN al.action = :actComment THEN 1 ELSE 0 END), 0)`,
        'commentsCount',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN al.action = :actMoved AND (al.metadata->>'targetColumnId' IN (:...completedStrParam) OR LOWER(COALESCE(al.metadata->>'toColumn', '')) ~ '(done|complete|completed|finished|closed|resolved|shipped)') THEN 1 ELSE 0 END), 0)`,
        'completedTransitionsCount',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN al.action = :actMoved AND (al.metadata->>'targetColumnId' IN (:...completedStrParam) OR LOWER(COALESCE(al.metadata->>'toColumn', '')) ~ '(done|complete|completed|finished|closed|resolved|shipped)') THEN al.task_id END)`,
        'completedInPeriod',
      )
      .addSelect(
        `COUNT(DISTINCT CASE WHEN al.action = :actMoved AND (al.metadata->>'sourceColumnId' IN (:...completedStrParam) OR LOWER(COALESCE(al.metadata->>'fromColumn', '')) ~ '(done|complete|completed|finished|closed|resolved|shipped)') AND NOT (al.metadata->>'targetColumnId' IN (:...completedStrParam) OR LOWER(COALESCE(al.metadata->>'toColumn', '')) ~ '(done|complete|completed|finished|closed|resolved|shipped)') THEN al.task_id END)`,
        'reopenedTasksCount',
      )
      .where(
        boardId
          ? 'al.board_id = :boardId'
          : '(al.workspace_id = :workspaceId OR b.workspace_id = :workspaceId)',
        boardId ? { boardId } : { workspaceId },
      )
      .andWhere('al.created_at >= :startDate', { startDate: resolved.startDate })
      .andWhere('al.created_at < :endDate', { endDate: resolved.endDate });

    const activityAgg = await activityAggQb
      .setParameters({
        actCreated: ActivityAction.TASK_CREATED,
        actMoved: ActivityAction.TASK_MOVED,
        actAssign: [ActivityAction.TASK_ASSIGNED, ActivityAction.TASK_UNASSIGNED],
        actComment: ActivityAction.COMMENT_ADDED,
        completedStrParam: completedParam,
      })
      .getRawOne<Record<string, string>>();

    const totalActivitiesCount = Number(activityAgg?.totalActivitiesCount ?? 0);
    const tasksCreatedCount = Number(activityAgg?.tasksCreatedCount ?? 0);
    const tasksMovedCount = Number(activityAgg?.tasksMovedCount ?? 0);
    const assignmentsCount = Number(activityAgg?.assignmentsCount ?? 0);
    const commentsCount = Number(activityAgg?.commentsCount ?? 0);
    const completedTransitionsCount = Number(activityAgg?.completedTransitionsCount ?? 0);
    const completedInPeriod = Number(activityAgg?.completedInPeriod ?? 0);
    const reopenedTasksCount = Number(activityAgg?.reopenedTasksCount ?? 0);

    // 4. Average Completion Time in Hours using completed_at - created_at
    const avgCompletionQb = this.taskRepo
      .createQueryBuilder('t')
      .innerJoin(BoardEntity, 'b', 'b.id = t.board_id')
      .select(
        'AVG(EXTRACT(EPOCH FROM (t.completed_at - t.created_at)) / 3600.0)',
        'avgHours',
      )
      .addSelect('COUNT(t.id)', 'sampleSize')
      .where('b.workspace_id = :workspaceId', { workspaceId })
      .andWhere('b.is_archived = false')
      .andWhere('t.is_archived = false')
      .andWhere('t.completed_at IS NOT NULL')
      .andWhere('t.completed_at >= :startDate', { startDate: resolved.startDate })
      .andWhere('t.completed_at < :endDate', { endDate: resolved.endDate })
      .andWhere('t.completed_at >= t.created_at');

    if (boardId) {
      avgCompletionQb.andWhere('b.id = :boardId', { boardId });
    }

    const avgCompletionRow = await avgCompletionQb.getRawOne<{
      avgHours: string | null;
      sampleSize: string;
    }>();

    const completedSampleSize = Number(avgCompletionRow?.sampleSize ?? 0);
    const averageCompletionTimeHours =
      completedSampleSize > 0 &&
      avgCompletionRow?.avgHours !== null &&
      avgCompletionRow?.avgHours !== undefined
        ? Math.round(Number(avgCompletionRow.avgHours) * 10) / 10
        : null;

    // 5. Member-wise Task Counts & Activity Productivity (explicitly period-scoped)
    const members = await this.memberRepo.find({
      where: { workspaceId },
      relations: ['user'],
    });

    const memberTaskRowsQb = this.taskAssigneeRepo
      .createQueryBuilder('ta')
      .innerJoin(TaskEntity, 't', 't.id = ta.task_id')
      .innerJoin(BoardEntity, 'b', 'b.id = t.board_id')
      .select('ta.user_id', 'userId')
      .addSelect(
        `COUNT(DISTINCT CASE WHEN ((t.created_at >= :startDate AND t.created_at < :endDate) OR (t.completed_at IS NOT NULL AND t.completed_at >= :startDate AND t.completed_at < :endDate)) THEN t.id END)`,
        'assignedCount',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.completed_at IS NOT NULL AND t.completed_at >= :startDate AND t.completed_at < :endDate THEN 1 ELSE 0 END), 0)`,
        'completedCount',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.created_at >= :startDate AND t.created_at < :endDate AND (t.completed_at IS NULL OR t.completed_at >= :endDate) AND t.column_id IN (:...inProgressParam) THEN 1 ELSE 0 END), 0)`,
        'inProgressCount',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.created_at >= :startDate AND t.created_at < :endDate AND (t.completed_at IS NULL OR t.completed_at >= :endDate) AND t.column_id IN (:...pendingParam) THEN 1 ELSE 0 END), 0)`,
        'pendingCount',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN t.due_date IS NOT NULL AND t.due_date >= :startDate AND t.due_date < :overdueCutoff AND (t.completed_at IS NULL OR t.completed_at >= :endDate) THEN 1 ELSE 0 END), 0)`,
        'overdueCount',
      )
      .where('b.workspace_id = :workspaceId', { workspaceId })
      .andWhere('b.is_archived = false')
      .andWhere('t.is_archived = false');

    if (boardId) {
      memberTaskRowsQb.andWhere('b.id = :boardId', { boardId });
    }

    const memberTaskRows = await memberTaskRowsQb
      .groupBy('ta.user_id')
      .setParameters({
        inProgressParam,
        pendingParam,
        overdueCutoff,
        startDate: resolved.startDate,
        endDate: resolved.endDate,
      })
      .getRawMany<Record<string, string>>();

    const memberActivityRows = await this.activityRepo
      .createQueryBuilder('al')
      .leftJoin(BoardEntity, 'b', 'b.id = al.board_id')
      .select('al.user_id', 'userId')
      .addSelect('COUNT(al.id)', 'activityCount')
      .addSelect(
        `COALESCE(SUM(CASE WHEN al.action = :actComment THEN 1 ELSE 0 END), 0)`,
        'commentsCount',
      )
      .where(
        boardId
          ? 'al.board_id = :boardId'
          : '(al.workspace_id = :workspaceId OR b.workspace_id = :workspaceId)',
        boardId ? { boardId } : { workspaceId },
      )
      .andWhere('al.created_at >= :startDate', { startDate: resolved.startDate })
      .andWhere('al.created_at < :endDate', { endDate: resolved.endDate })
      .groupBy('al.user_id')
      .setParameter('actComment', ActivityAction.COMMENT_ADDED)
      .getRawMany<Record<string, string>>();

    const taskByUser = new Map(memberTaskRows.map((r) => [r.userId, r]));
    const actByUser = new Map(memberActivityRows.map((r) => [r.userId, r]));

    const memberTaskCounts: MemberTaskMetrics[] = members
      .map((m) => {
        const tRow = taskByUser.get(m.userId);
        const aRow = actByUser.get(m.userId);
        const assignedCount = Number(tRow?.assignedCount ?? 0);
        const memberCompleted = Number(tRow?.completedCount ?? 0);
        const memberInProgress = Number(tRow?.inProgressCount ?? 0);
        const memberPending = Number(tRow?.pendingCount ?? 0);
        const memberOverdue = Number(tRow?.overdueCount ?? 0);
        const completionRate =
          assignedCount > 0 ? Math.round((memberCompleted / assignedCount) * 100) : 0;

        return {
          userId: m.userId,
          name: m.user?.name || 'Unknown User',
          email: m.user?.email || '',
          avatarUrl: m.user?.avatarUrl || null,
          role: m.role,
          assignedCount,
          completedCount: memberCompleted,
          inProgressCount: memberInProgress,
          pendingCount: memberPending,
          overdueCount: memberOverdue,
          completionRate,
          activityCount: Number(aRow?.activityCount ?? 0),
          commentsCount: Number(aRow?.commentsCount ?? 0),
        };
      })
      .sort((a, b) => b.completedCount - a.completedCount || b.assignedCount - a.assignedCount);

    // 6. Time-series: Tasks Created vs Completed per Day Bucket
    const timeSeries = await this.buildTimeSeries(
      workspaceId,
      resolved,
      completedParam,
      boardId,
    );

    // 7. Recent Activities Timeline (capped at 30)
    const recentLogs = await this.activityRepo
      .createQueryBuilder('al')
      .leftJoinAndSelect('al.user', 'user')
      .leftJoinAndSelect('al.task', 'task')
      .leftJoinAndSelect('al.board', 'board')
      .where(
        boardId
          ? 'al.board_id = :boardId'
          : '(al.workspace_id = :workspaceId OR board.workspace_id = :workspaceId)',
        boardId ? { boardId } : { workspaceId },
      )
      .andWhere('al.created_at >= :startDate', { startDate: resolved.startDate })
      .andWhere('al.created_at < :endDate', { endDate: resolved.endDate })
      .orderBy('al.createdAt', 'DESC')
      .take(30)
      .getMany();

    const columnTitleById = new Map(columns.map((c) => [c.id, c.title]));
    const recentActivities: ReportActivityItem[] = recentLogs.map((log) => ({
      id: log.id,
      action: log.action,
      actorId: log.userId,
      actorName: log.user?.name || 'System',
      actorAvatarUrl: log.user?.avatarUrl || null,
      taskId: log.taskId,
      taskTitle: log.task?.title || (log.metadata?.title as string) || (log.metadata?.taskTitle as string) || null,
      boardTitle: log.board?.title || null,
      details: this.formatActivityDetails(log, columnTitleById),
      createdAt: log.createdAt.toISOString(),
    }));

    const completionPercentage =
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const createdInPeriod = newlyCreatedTasks;
    const effectiveCompletedInPeriod = completedTasks;
    const createdVsCompletedRatio =
      createdInPeriod > 0
        ? Math.round((effectiveCompletedInPeriod / createdInPeriod) * 100) / 100
        : null;

    const payload: ReportDataPayload = {
      schemaVersion: REPORT_SCHEMA_VERSION,
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        description: workspace.description,
      },
      period: {
        type: resolved.type,
        key: resolved.key,
        label: resolved.label,
        startDate: resolved.startDate.toISOString(),
        endDate: resolved.endDate.toISOString(),
        timeZone: resolved.timeZone,
      },
      generatedAt: now.toISOString(),
      taskStatistics: {
        totalTasks,
        completedTasks,
        pendingTasks,
        inProgressTasks,
        overdueTasks,
        newlyCreatedTasks,
        memberTaskCounts,
      },
      productivityAnalytics: {
        completionPercentage,
        createdInPeriod,
        completedInPeriod: effectiveCompletedInPeriod,
        completedOnTimeTasks,
        completedLateTasks,
        createdVsCompletedRatio,
        carriedForwardTasksCount,
        averageCompletionTimeHours,
        completedSampleSize,
        timeSeries,
        statusBreakdown: [
          { name: 'Completed', value: completedTasks, color: '#10b981' },
          { name: 'In Progress', value: inProgressTasks, color: '#3b82f6' },
          { name: 'Pending', value: pendingTasks, color: '#94a3b8' },
        ],
      },
      activitySummary: {
        totalActivitiesCount,
        tasksCreatedCount,
        tasksMovedCount,
        assignmentsCount,
        commentsCount,
        completedTransitionsCount,
        reopenedTasksCount,
        recentActivities,
      },
      observations: [],
    };

    payload.observations = this.buildObservations(payload);
    return payload;
  }

  private classifyColumns(
    columns: { id: string; boardId: string; title: string; position: number }[],
  ): {
    completedIds: string[];
    pendingIds: string[];
    inProgressIds: string[];
  } {
    const byBoard = new Map<string, typeof columns>();
    for (const col of columns) {
      const list = byBoard.get(col.boardId) || [];
      list.push(col);
      byBoard.set(col.boardId, list);
    }

    const completedIds: string[] = [];
    const pendingIds: string[] = [];
    const inProgressIds: string[] = [];

    for (const [, boardCols] of byBoard) {
      const sorted = [...boardCols].sort((a, b) => a.position - b.position);
      sorted.forEach((col, index) => {
        if (isCompletedColumnTitle(col.title)) {
          completedIds.push(col.id);
        } else if (isPendingColumnTitle(col.title) || index === 0) {
          pendingIds.push(col.id);
        } else {
          inProgressIds.push(col.id);
        }
      });
    }

    return { completedIds, pendingIds, inProgressIds };
  }

  private async buildTimeSeries(
    workspaceId: string,
    resolved: ResolvedReportPeriod,
    completedParam: string[],
    boardId?: string,
  ): Promise<ReportTimeSeriesPoint[]> {
    const createdRowsQb = this.taskRepo
      .createQueryBuilder('t')
      .innerJoin(BoardEntity, 'b', 'b.id = t.board_id')
      .select(`TO_CHAR(t.created_at AT TIME ZONE :tz, 'YYYY-MM-DD')`, 'dateKey')
      .addSelect('COUNT(t.id)', 'cnt')
      .where('b.workspace_id = :workspaceId', { workspaceId })
      .andWhere('b.is_archived = false')
      .andWhere('t.is_archived = false')
      .andWhere('t.created_at >= :startDate', { startDate: resolved.startDate })
      .andWhere('t.created_at < :endDate', { endDate: resolved.endDate });

    if (boardId) {
      createdRowsQb.andWhere('b.id = :boardId', { boardId });
    }

    const createdRows = await createdRowsQb
      .groupBy('"dateKey"')
      .setParameter('tz', resolved.timeZone)
      .getRawMany<{ dateKey: string; cnt: string }>();

    const completedRows = await this.activityRepo
      .createQueryBuilder('al')
      .leftJoin(BoardEntity, 'b', 'b.id = al.board_id')
      .select(`TO_CHAR(al.created_at AT TIME ZONE :tz, 'YYYY-MM-DD')`, 'dateKey')
      .addSelect('COUNT(DISTINCT al.task_id)', 'cnt')
      .where(
        boardId
          ? 'al.board_id = :boardId'
          : '(al.workspace_id = :workspaceId OR b.workspace_id = :workspaceId)',
        boardId ? { boardId } : { workspaceId },
      )
      .andWhere('al.action = :actMoved', { actMoved: ActivityAction.TASK_MOVED })
      .andWhere('al.created_at >= :startDate', { startDate: resolved.startDate })
      .andWhere('al.created_at < :endDate', { endDate: resolved.endDate })
      .andWhere(
        `(al.metadata->>'targetColumnId' IN (:...completedParam) OR LOWER(COALESCE(al.metadata->>'toColumn', '')) ~ '(done|complete|completed|finished|closed|resolved|shipped)')`,
        { completedParam },
      )
      .groupBy('"dateKey"')
      .setParameter('tz', resolved.timeZone)
      .getRawMany<{ dateKey: string; cnt: string }>();

    const createdMap = new Map(createdRows.map((r) => [r.dateKey, Number(r.cnt)]));
    const completedMap = new Map(completedRows.map((r) => [r.dateKey, Number(r.cnt)]));

    return resolved.bucketDates.map((dateKey) => ({
      dateKey,
      label: dateKey.slice(5), // MM-DD
      createdCount: createdMap.get(dateKey) ?? 0,
      completedCount: completedMap.get(dateKey) ?? 0,
    }));
  }

  private formatActivityDetails(
    log: ActivityLogEntity,
    columnTitleById: Map<string, string>,
  ): string {
    const taskTitle =
      log.task?.title ||
      (log.metadata?.title as string) ||
      (log.metadata?.taskTitle as string) ||
      'a task';

    switch (log.action) {
      case ActivityAction.TASK_CREATED:
        return `Created task "${taskTitle}"`;
      case ActivityAction.TASK_MOVED: {
        const fromCol =
          (log.metadata?.fromColumn as string) ||
          columnTitleById.get(log.metadata?.sourceColumnId as string) ||
          'previous column';
        const toCol =
          (log.metadata?.toColumn as string) ||
          columnTitleById.get(log.metadata?.targetColumnId as string) ||
          'target column';
        return `Moved "${taskTitle}" from ${fromCol} to ${toCol}`;
      }
      case ActivityAction.TASK_ASSIGNED:
        return `Updated assignments on "${taskTitle}"`;
      case ActivityAction.TASK_UNASSIGNED:
        return `Removed assignee on "${taskTitle}"`;
      case ActivityAction.COMMENT_ADDED:
        return `Commented on "${taskTitle}"`;
      case ActivityAction.TASK_UPDATED:
        return `Updated details on "${taskTitle}"`;
      case ActivityAction.TASK_DELETED:
        return `Deleted task "${taskTitle}"`;
      case ActivityAction.AUTOMATION_CREATED:
        return `Created automation "${log.metadata?.automationName || 'Automation'}"`;
      case ActivityAction.AUTOMATION_UPDATED:
        return `Updated automation "${log.metadata?.automationName || 'Automation'}"`;
      case ActivityAction.AUTOMATION_PAUSED:
        return `Paused automation "${log.metadata?.automationName || 'Automation'}"`;
      case ActivityAction.AUTOMATION_RESUMED:
        return `Resumed automation "${log.metadata?.automationName || 'Automation'}"`;
      case ActivityAction.AUTOMATION_DELETED:
        return `Deleted automation "${log.metadata?.automationName || 'Automation'}"`;
      default:
        return `${log.action.replace(/_/g, ' ').toLowerCase()}`;
    }
  }

  private buildObservations(report: ReportDataPayload): ReportObservation[] {
    const observations: ReportObservation[] = [];
    const { taskStatistics, productivityAnalytics, activitySummary } = report;

    if (taskStatistics.overdueTasks > 0) {
      observations.push({
        type: 'warning',
        title: 'Overdue Tasks Attention Needed',
        message: `${taskStatistics.overdueTasks} task${taskStatistics.overdueTasks > 1 ? 's are' : ' is'} past due and not yet completed.`,
      });
    }

    if (taskStatistics.totalTasks > 0 && productivityAnalytics.completionPercentage >= 75) {
      observations.push({
        type: 'positive',
        title: 'Strong Workspace Completion Rate',
        message: `${productivityAnalytics.completionPercentage}% of active workspace tasks are completed.`,
      });
    }

    if (
      productivityAnalytics.createdInPeriod > 0 &&
      productivityAnalytics.completedInPeriod >= productivityAnalytics.createdInPeriod
    ) {
      observations.push({
        type: 'positive',
        title: 'Positive Throughput Balance',
        message: `Team completed ${productivityAnalytics.completedInPeriod} tasks compared to ${productivityAnalytics.createdInPeriod} newly created during this period.`,
      });
    } else if (
      productivityAnalytics.createdInPeriod > productivityAnalytics.completedInPeriod + 3
    ) {
      observations.push({
        type: 'info',
        title: 'Growing Backlog Trend',
        message: `${productivityAnalytics.createdInPeriod} new tasks were created while ${productivityAnalytics.completedInPeriod} were completed in this period.`,
      });
    }

    if (activitySummary.reopenedTasksCount > 0) {
      observations.push({
        type: 'warning',
        title: 'Reopened Tasks Detected',
        message: `${activitySummary.reopenedTasksCount} task${activitySummary.reopenedTasksCount > 1 ? 's were' : ' was'} moved back from a completed column during this period.`,
      });
    }

    const topContributor = taskStatistics.memberTaskCounts[0];
    if (topContributor && topContributor.completedCount > 0) {
      observations.push({
        type: 'info',
        title: 'Top Contributor',
        message: `${topContributor.name} leads with ${topContributor.completedCount} completed task${topContributor.completedCount > 1 ? 's' : ''} (${topContributor.completionRate}% completion rate).`,
      });
    }

    if (observations.length === 0) {
      observations.push({
        type: 'info',
        title: 'Steady Workspace Activity',
        message: 'No critical bottlenecks or overdue spikes detected for this period.',
      });
    }

    return observations;
  }
}
