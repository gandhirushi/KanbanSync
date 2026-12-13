import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoardEntity } from '../../boards/entities/board.entity';
import { ColumnEntity } from '../../columns/entities/column.entity';
import { CommentEntity } from '../../comments/entities/comment.entity';
import {
  isCompletedColumnTitle,
  isPendingColumnTitle,
} from '../../common/utils/column-status.util';
import { ReportsService } from '../../reports/reports.service';
import { resolveReportPeriod } from '../../reports/utils/report-period.util';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import {
  InternalProjectSnapshot,
  InternalTaskSummaryItem,
  ProjectSummaryIncludedSections,
  ProjectSummaryType,
} from '../interfaces/project-summary.interface';

const DUMMY_UUID = '00000000-0000-0000-0000-000000000000';
const MAX_TASKS_PER_SLICE = 25;

@Injectable()
export class ProjectSummaryDataService {
  constructor(
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    @InjectRepository(ColumnEntity)
    private readonly columnRepo: Repository<ColumnEntity>,
    @InjectRepository(TaskEntity)
    private readonly taskRepo: Repository<TaskEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    private readonly reportsService: ReportsService,
    @Optional()
    @InjectRepository(CommentEntity)
    private readonly commentRepo?: Repository<CommentEntity>,
    @Optional()
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo?: Repository<WorkspaceEntity>,
  ) {}

  async collectInternalData(params: {
    workspaceId: string;
    boardId?: string | null;
    summaryType: ProjectSummaryType;
    includeSections?: Partial<ProjectSummaryIncludedSections> | null;
    customStartDate?: string | null;
    customEndDate?: string | null;
    timeZone?: string;
    referenceInstant?: Date;
  }): Promise<InternalProjectSnapshot> {
    const sections: ProjectSummaryIncludedSections = {
      overview: Boolean(params.includeSections?.overview),
      completedTasks: Boolean(params.includeSections?.completedTasks),
      pendingTasks: Boolean(params.includeSections?.pendingTasks),
      overdueTasks: Boolean(params.includeSections?.overdueTasks),
      memberProductivity: Boolean(params.includeSections?.memberProductivity),
      teamActivity: Boolean(params.includeSections?.teamActivity),
      taskActivityHistory: Boolean(params.includeSections?.taskActivityHistory),
      commentsAndDiscussions: Boolean(
        params.includeSections?.commentsAndDiscussions,
      ),
    };

    const timeZone =
      params.timeZone || this.reportsService.getConfiguredTimeZone();
    const now = params.referenceInstant ?? new Date();
    const period = this.mapSummaryTypeToReportPeriod(params.summaryType);

    const resolvedPeriod = resolveReportPeriod({
      period,
      startDate:
        period === ReportPeriodType.CUSTOM
          ? params.customStartDate || undefined
          : undefined,
      endDate:
        period === ReportPeriodType.CUSTOM
          ? params.customEndDate || undefined
          : undefined,
      timeZone,
      now,
    });

    const [workspace, selectedBoard] = await Promise.all([
      this.workspaceRepo
        ? this.workspaceRepo.findOne({ where: { id: params.workspaceId } })
        : Promise.resolve(null),
      params.boardId
        ? this.boardRepo.findOne({
            where: {
              id: params.boardId,
              workspaceId: params.workspaceId,
              isArchived: false,
            },
          })
        : Promise.resolve(null),
    ]);

    if (this.workspaceRepo && !workspace) {
      throw new NotFoundException(`Workspace "${params.workspaceId}" not found`);
    }
    if (params.boardId && !selectedBoard) {
      throw new NotFoundException(
        `Board "${params.boardId}" was not found or is archived.`,
      );
    }

    const hasAnySection = Object.values(sections).some(Boolean);

    if (!hasAnySection) {
      return {
        summaryType: params.summaryType,
        includedSections: sections,
        hasInternalData: false,
        workspace: {
          id: workspace?.id || params.workspaceId,
          name: workspace?.name || 'Workspace',
          slug: workspace?.slug || 'workspace',
          description: workspace?.description ?? null,
        },
        board: selectedBoard
          ? { id: selectedBoard.id, title: selectedBoard.title }
          : null,
        period: {
          type: resolvedPeriod.type,
          label: resolvedPeriod.label,
          startDate: resolvedPeriod.startDate.toISOString(),
          endDate: resolvedPeriod.endDate.toISOString(),
          timeZone: resolvedPeriod.timeZone,
        },
        counts: {},
        completedTasks: [],
        pendingTasks: [],
        overdueTasks: [],
        memberProductivity: [],
        teamActivity: undefined,
        recentComments: [],
        observations: [],
      };
    }

    const needsReport =
      sections.overview ||
      sections.memberProductivity ||
      sections.teamActivity ||
      Boolean(sections.taskActivityHistory);

    const needsTaskSlices =
      sections.completedTasks || sections.pendingTasks || sections.overdueTasks;

    const [report, boardsCount, membersCount, slices, recentComments] =
      await Promise.all([
        needsReport
          ? this.reportsService.calculateReport(
              params.workspaceId,
              resolvedPeriod,
              params.boardId || undefined,
            )
          : Promise.resolve(null),
        sections.overview
          ? this.boardRepo.count({
              where: { workspaceId: params.workspaceId, isArchived: false },
            })
          : Promise.resolve(undefined),
        sections.overview
          ? this.memberRepo.count({
              where: { workspaceId: params.workspaceId },
            })
          : Promise.resolve(undefined),
        needsTaskSlices
          ? this.fetchTaskSlices({
              workspaceId: params.workspaceId,
              boardId: params.boardId || null,
              startDate: resolvedPeriod.startDate,
              endDate: resolvedPeriod.endDate,
              includeCompleted: sections.completedTasks,
              includePending: sections.pendingTasks,
              includeOverdue: sections.overdueTasks,
              now,
            })
          : Promise.resolve({
              completedTasks: [],
              pendingTasks: [],
              overdueTasks: [],
              completedTotal: 0,
              pendingTotal: 0,
              overdueTotal: 0,
            }),
        sections.commentsAndDiscussions && this.commentRepo
          ? this.fetchRecentComments({
              workspaceId: params.workspaceId,
              boardId: params.boardId || null,
              startDate: resolvedPeriod.startDate,
              endDate: resolvedPeriod.endDate,
            })
          : Promise.resolve([]),
      ]);

    const counts: InternalProjectSnapshot['counts'] = {};
    if (sections.overview && report) {
      counts.boardsCount = selectedBoard ? 1 : (boardsCount ?? 0);
      counts.membersCount = membersCount ?? 0;
      counts.totalTasks = report.taskStatistics.totalTasks;
      counts.newlyCreatedTasks = report.taskStatistics.newlyCreatedTasks;
    }
    if (sections.completedTasks) {
      counts.completedTasks = report
        ? report.taskStatistics.completedTasks
        : slices.completedTotal;
      if (report) {
        counts.completionPercentage =
          report.productivityAnalytics.completionPercentage;
      }
    }
    if (sections.pendingTasks) {
      counts.pendingTasks = report
        ? report.taskStatistics.pendingTasks
        : slices.pendingTotal;
      if (report) {
        counts.inProgressTasks = report.taskStatistics.inProgressTasks;
      }
    }
    if (sections.overdueTasks) {
      counts.overdueTasks = report
        ? report.taskStatistics.overdueTasks
        : slices.overdueTotal;
    }
    if (sections.teamActivity && report) {
      counts.totalActivitiesCount = report.activitySummary.totalActivitiesCount;
    }

    const filteredObservations =
      sections.overview && report
        ? report.observations.filter((obs) => {
            const text = `${obs.title} ${obs.message}`.toLowerCase();
            if (!sections.overdueTasks && text.includes('overdue')) return false;
            if (!sections.pendingTasks && text.includes('pending')) return false;
            if (!sections.memberProductivity && text.includes('member'))
              return false;
            if (
              !sections.teamActivity &&
              !sections.taskActivityHistory &&
              text.includes('activity')
            ) {
              return false;
            }
            return true;
          })
        : [];

    const includeTeamSummary = sections.teamActivity && report;
    const includeActivityHistory =
      Boolean(sections.taskActivityHistory) && Boolean(report);

    return {
      summaryType: params.summaryType,
      includedSections: sections,
      hasInternalData: true,
      workspace: {
        id: report?.workspace.id || workspace?.id || params.workspaceId,
        name: report?.workspace.name || workspace?.name || 'Workspace',
        slug: report?.workspace.slug || workspace?.slug || 'workspace',
        description:
          report?.workspace.description ?? workspace?.description ?? null,
      },
      board: selectedBoard
        ? { id: selectedBoard.id, title: selectedBoard.title }
        : null,
      period: {
        type: report?.period.type || resolvedPeriod.type,
        label: report?.period.label || resolvedPeriod.label,
        startDate:
          report?.period.startDate || resolvedPeriod.startDate.toISOString(),
        endDate: report?.period.endDate || resolvedPeriod.endDate.toISOString(),
        timeZone: report?.period.timeZone || resolvedPeriod.timeZone,
      },
      counts,
      completedTasks: sections.completedTasks ? slices.completedTasks : [],
      pendingTasks: sections.pendingTasks ? slices.pendingTasks : [],
      overdueTasks: sections.overdueTasks ? slices.overdueTasks : [],
      memberProductivity:
        sections.memberProductivity && report
          ? report.taskStatistics.memberTaskCounts.slice(0, 25).map((m) => ({
              userId: m.userId,
              name: m.name,
              role: m.role,
              assignedCount: m.assignedCount,
              completedCount: m.completedCount,
              inProgressCount: m.inProgressCount,
              pendingCount: m.pendingCount,
              overdueCount: m.overdueCount,
              completionRate: m.completionRate,
              activityCount: m.activityCount,
              commentsCount: m.commentsCount,
            }))
          : [],
      teamActivity:
        includeTeamSummary || includeActivityHistory
          ? {
              totalActivitiesCount: includeTeamSummary
                ? report!.activitySummary.totalActivitiesCount
                : 0,
              tasksCreatedCount: includeTeamSummary
                ? report!.activitySummary.tasksCreatedCount
                : 0,
              tasksMovedCount: includeTeamSummary
                ? report!.activitySummary.tasksMovedCount
                : 0,
              assignmentsCount: includeTeamSummary
                ? report!.activitySummary.assignmentsCount
                : 0,
              commentsCount: includeTeamSummary
                ? report!.activitySummary.commentsCount
                : 0,
              completedTransitionsCount: includeTeamSummary
                ? report!.activitySummary.completedTransitionsCount
                : 0,
              reopenedTasksCount: includeTeamSummary
                ? report!.activitySummary.reopenedTasksCount
                : 0,
              recentActivities: includeActivityHistory
                ? report!.activitySummary.recentActivities
                    .slice(0, 20)
                    .map((a) => ({
                      action: a.action,
                      actorName: a.actorName,
                      taskTitle: a.taskTitle,
                      boardTitle: a.boardTitle,
                      createdAt: a.createdAt,
                    }))
                : [],
            }
          : undefined,
      recentComments: sections.commentsAndDiscussions ? recentComments : [],
      observations: filteredObservations,
    };
  }

  private mapSummaryTypeToReportPeriod(
    summaryType: ProjectSummaryType,
  ): ReportPeriodType {
    switch (summaryType) {
      case ProjectSummaryType.DAILY_ACTIVITY:
        return ReportPeriodType.DAILY;
      case ProjectSummaryType.MONTHLY_ACTIVITY:
        return ReportPeriodType.MONTHLY;
      case ProjectSummaryType.CUSTOM_DATE_RANGE:
        return ReportPeriodType.CUSTOM;
      default:
        return ReportPeriodType.WEEKLY;
    }
  }

  private async fetchTaskSlices(params: {
    workspaceId: string;
    boardId: string | null;
    startDate: Date;
    endDate: Date;
    includeCompleted: boolean;
    includePending: boolean;
    includeOverdue: boolean;
    now: Date;
  }): Promise<{
    completedTasks: InternalTaskSummaryItem[];
    pendingTasks: InternalTaskSummaryItem[];
    overdueTasks: InternalTaskSummaryItem[];
    completedTotal: number;
    pendingTotal: number;
    overdueTotal: number;
  }> {
    const colQb = this.columnRepo
      .createQueryBuilder('c')
      .innerJoin(BoardEntity, 'b', 'b.id = c.board_id')
      .select(['c.id AS id', 'c.title AS title'])
      .where('b.workspace_id = :workspaceId', { workspaceId: params.workspaceId })
      .andWhere('b.is_archived = false')
      .andWhere('c.is_archived = false');

    if (params.boardId) {
      colQb.andWhere('b.id = :boardId', { boardId: params.boardId });
    }

    const columns = await colQb.getRawMany<{ id: string; title: string }>();
    const completedIds = columns
      .filter((c) => isCompletedColumnTitle(c.title))
      .map((c) => c.id);
    const completedParam = completedIds.length > 0 ? completedIds : [DUMMY_UUID];

    const baseQb = () => {
      const qb = this.taskRepo
        .createQueryBuilder('t')
        .innerJoinAndSelect('t.board', 'board')
        .leftJoinAndSelect('t.column', 'column')
        .leftJoinAndSelect('t.assignees', 'assignees')
        .leftJoinAndSelect('assignees.user', 'assigneeUser')
        .where('board.workspace_id = :workspaceId', {
          workspaceId: params.workspaceId,
        })
        .andWhere('board.is_archived = false')
        .andWhere('t.is_archived = false');
      if (params.boardId) {
        qb.andWhere('board.id = :boardId', { boardId: params.boardId });
      }
      return qb;
    };

    const [
      [completedRows, completedTotal],
      [pendingRows, pendingTotal],
      [overdueRows, overdueTotal],
    ] = await Promise.all([
      params.includeCompleted
        ? baseQb()
            .andWhere('t.completed_at IS NOT NULL')
            .andWhere('t.completed_at >= :startDate', {
              startDate: params.startDate,
            })
            .andWhere('t.completed_at < :endDate', { endDate: params.endDate })
            .orderBy('t.completedAt', 'DESC')
            .take(MAX_TASKS_PER_SLICE)
            .getManyAndCount()
        : Promise.resolve([[], 0] as [TaskEntity[], number]),
      params.includePending
        ? baseQb()
            .andWhere('t.completed_at IS NULL')
            .andWhere('t.column_id NOT IN (:...completedParam)', {
              completedParam,
            })
            .orderBy('t.dueDate', 'ASC', 'NULLS LAST')
            .addOrderBy('t.updatedAt', 'DESC')
            .take(MAX_TASKS_PER_SLICE)
            .getManyAndCount()
        : Promise.resolve([[], 0] as [TaskEntity[], number]),
      params.includeOverdue
        ? baseQb()
            .andWhere('t.completed_at IS NULL')
            .andWhere('t.column_id NOT IN (:...completedParam)', {
              completedParam,
            })
            .andWhere('t.due_date IS NOT NULL')
            .andWhere('t.due_date < :now', { now: params.now })
            .orderBy('t.dueDate', 'ASC')
            .take(MAX_TASKS_PER_SLICE)
            .getManyAndCount()
        : Promise.resolve([[], 0] as [TaskEntity[], number]),
    ]);

    const toItem = (
      t: TaskEntity,
      includeOverdue = false,
    ): InternalTaskSummaryItem => {
      const daysOverdue =
        includeOverdue && t.dueDate
          ? Math.max(
              1,
              Math.floor(
                (params.now.getTime() - t.dueDate.getTime()) / 86400000,
              ),
            )
          : undefined;
      return {
        id: t.id,
        title: t.title,
        boardTitle: t.board?.title || null,
        columnTitle: t.column?.title || null,
        priority: t.priority,
        assignees: (t.assignees || []).map((a) => a.user?.name || 'Member'),
        dueDate: t.dueDate ? t.dueDate.toISOString() : null,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        daysOverdue,
      };
    };

    const filteredPending = pendingRows.filter(
      (t) =>
        isPendingColumnTitle(t.column?.title || '') ||
        !isCompletedColumnTitle(t.column?.title || ''),
    );

    return {
      completedTasks: completedRows.map((t) => toItem(t)),
      pendingTasks: filteredPending.map((t) => toItem(t)),
      overdueTasks: overdueRows.map((t) => toItem(t, true)),
      completedTotal,
      pendingTotal:
        filteredPending.length < pendingRows.length
          ? filteredPending.length
          : pendingTotal,
      overdueTotal,
    };
  }

  private async fetchRecentComments(params: {
    workspaceId: string;
    boardId: string | null;
    startDate: Date;
    endDate: Date;
  }) {
    if (!this.commentRepo) return [];
    const qb = this.commentRepo
      .createQueryBuilder('c')
      .innerJoinAndSelect('c.task', 'task')
      .innerJoinAndSelect('task.board', 'board')
      .leftJoinAndSelect('c.author', 'author')
      .where('board.workspace_id = :workspaceId', {
        workspaceId: params.workspaceId,
      })
      .andWhere('board.is_archived = false')
      .andWhere('task.is_archived = false')
      .andWhere('c.created_at >= :startDate', { startDate: params.startDate })
      .andWhere('c.created_at < :endDate', { endDate: params.endDate })
      .orderBy('c.createdAt', 'DESC')
      .take(20);

    if (params.boardId) {
      qb.andWhere('board.id = :boardId', { boardId: params.boardId });
    }

    const rows = await qb.getMany();
    return rows.map((c) => ({
      authorName: c.author?.name || 'Member',
      taskTitle: c.task?.title || 'Task',
      boardTitle: c.task?.board?.title || null,
      excerpt: (c.content || '').slice(0, 180),
      createdAt: c.createdAt.toISOString(),
    }));
  }
}
