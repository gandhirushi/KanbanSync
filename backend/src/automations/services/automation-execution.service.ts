import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoardEntity } from '../../boards/entities/board.entity';
import { ColumnEntity } from '../../columns/entities/column.entity';
import {
  isCompletedColumnTitle,
  isPendingColumnTitle,
} from '../../common/utils/column-status.util';
import { MailService } from '../../mail/mail.service';
import { ReportsPdfService } from '../../reports/reports-pdf.service';
import { ReportsService } from '../../reports/reports.service';
import { resolveReportPeriod } from '../../reports/utils/report-period.util';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { AutomationExecutionEntity } from '../entities/automation-execution.entity';
import { AutomationEntity } from '../entities/automation.entity';
import {
  AutomationActionType,
  AutomationExecutionStatus,
  AutomationExecutionTriggerSource,
} from '../interfaces/automation.interface';
import {
  AutomationEmailTemplate,
  DigestTaskItem,
} from '../templates/automation-email.template';
import { resolveAutomationReportingParams } from '../utils/automation-schedule.util';

const DUMMY_UUID = '00000000-0000-0000-0000-000000000000';
const MAX_DIGEST_ITEMS_PER_SECTION = 25;

export interface AutomationRunOutcome {
  executionId: string;
  status: AutomationExecutionStatus;
  recipientCount: number;
  simulated: boolean;
  message: string;
}

export type CustomAutomationActionHandler = (
  automation: AutomationEntity,
  executionId: string,
  options: {
    triggerSource: AutomationExecutionTriggerSource;
    referenceInstant?: Date;
    attempt?: number;
  },
) => Promise<AutomationRunOutcome>;

@Injectable()
export class AutomationExecutionService {
  private readonly logger = new Logger(AutomationExecutionService.name);
  private readonly customHandlers = new Map<
    AutomationActionType,
    CustomAutomationActionHandler
  >();

  constructor(
    @InjectRepository(AutomationEntity)
    private readonly automationRepo: Repository<AutomationEntity>,
    @InjectRepository(AutomationExecutionEntity)
    private readonly executionRepo: Repository<AutomationExecutionEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    @InjectRepository(ColumnEntity)
    private readonly columnRepo: Repository<ColumnEntity>,
    @InjectRepository(TaskEntity)
    private readonly taskRepo: Repository<TaskEntity>,
    private readonly reportsService: ReportsService,
    private readonly reportsPdfService: ReportsPdfService,
    private readonly mailService: MailService,
  ) {}

  registerCustomActionHandler(
    actionType: AutomationActionType,
    handler: CustomAutomationActionHandler,
  ): void {
    this.customHandlers.set(actionType, handler);
  }

  /**
   * Executes an approved, sandboxed automation action and records results in `automation_executions`.
   * Never evaluates raw user scripts.
   */
  async executeAutomation(
    automation: AutomationEntity,
    executionId: string,
    options: {
      triggerSource: AutomationExecutionTriggerSource;
      referenceInstant?: Date;
      attempt?: number;
      actorUserId?: string;
    },
  ): Promise<AutomationRunOutcome> {
    const customHandler = this.customHandlers.get(automation.actionType);
    if (customHandler) {
      return customHandler(automation, executionId, options);
    }

    const referenceInstant = options.referenceInstant ?? new Date();
    const isManual =
      options.triggerSource === AutomationExecutionTriggerSource.MANUAL;
    const actingUserId = options.actorUserId || automation.userId;

    if (!isManual && !automation.isEnabled) {
      const msg = 'Automation is paused and cannot execute scheduled runs.';
      await this.markFailed(automation, executionId, msg, options.attempt);
      return {
        executionId,
        status: AutomationExecutionStatus.FAILED,
        recipientCount: 0,
        simulated: false,
        message: msg,
      };
    }

    try {
      // 1. Re-verify workspace access and role at execution time
      const membership = await this.memberRepo.findOne({
        where: {
          workspaceId: automation.workspaceId,
          userId: actingUserId,
        },
        relations: ['workspace'],
      });
      const isOwner =
        membership?.role === WorkspaceRole.OWNER ||
        membership?.workspace?.ownerId === actingUserId;
      if (!membership || (!isOwner && membership.role === WorkspaceRole.VIEWER)) {
        const msg =
          'Automation actor no longer has non-VIEWER access to the target workspace.';
        await this.markFailed(automation, executionId, msg, options.attempt);
        return {
          executionId,
          status: AutomationExecutionStatus.FAILED,
          recipientCount: 0,
          simulated: false,
          message: msg,
        };
      }

      if (automation.boardId) {
        const board = await this.boardRepo.findOne({
          where: {
            id: automation.boardId,
            workspaceId: automation.workspaceId,
            isArchived: false,
          },
        });
        if (!board) {
          const msg = 'Configured board no longer exists or is archived.';
          await this.markFailed(automation, executionId, msg, options.attempt);
          return {
            executionId,
            status: AutomationExecutionStatus.FAILED,
            recipientCount: 0,
            simulated: false,
            message: msg,
          };
        }
      }

      // 2. Compute reporting period & report data via existing ReportsService
      const periodParams = resolveAutomationReportingParams(
        automation,
        referenceInstant,
        isManual,
      );
      const resolvedPeriod = resolveReportPeriod({
        period: periodParams.period,
        referenceDate: periodParams.referenceDate,
        startDate: periodParams.startDate,
        endDate: periodParams.endDate,
        timeZone: periodParams.timeZone,
        now: referenceInstant,
      });

      const report = await this.reportsService.calculateReport(
        automation.workspaceId,
        resolvedPeriod,
        periodParams.boardId,
      );

      // 3. Query bounded task slices for email sections
      const { completedTasks, pendingTasks, overdueTasks } =
        await this.fetchTaskSlices(
          automation.workspaceId,
          automation.boardId,
          resolvedPeriod.startDate,
          resolvedPeriod.endDate,
          automation.actionConfig?.includeSections ?? {
            completedTasks: true,
            pendingTasks: true,
            overdueTasks: true,
            memberProductivity: true,
          },
        );

      const renderInput = {
        automation,
        report,
        completedTasks,
        pendingTasks,
        overdueTasks,
        triggerSource: options.triggerSource,
      };

      const subject = AutomationEmailTemplate.buildSubject(renderInput);
      const html = AutomationEmailTemplate.buildHtml(renderInput);
      const text = AutomationEmailTemplate.buildPlainText(renderInput);

      const attachments = [];
      if (
        automation.actionType === AutomationActionType.SEND_PROJECT_REPORT &&
        automation.actionConfig?.attachPdf
      ) {
        const pdfBuffer =
          await this.reportsPdfService.generatePdfBuffer(report);
        const safeSlug = report.workspace.slug.replace(/[^a-z0-9-_]/gi, '-');
        attachments.push({
          filename: `kanban-report-${safeSlug}-${report.period.type.toLowerCase()}-${report.period.key}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        });
      }

      const primaryRecipient = automation.recipients?.[0];
      if (!primaryRecipient) {
        const msg = 'No primary recipient email configured.';
        await this.markFailed(automation, executionId, msg, options.attempt);
        return {
          executionId,
          status: AutomationExecutionStatus.FAILED,
          recipientCount: 0,
          simulated: false,
          message: msg,
        };
      }

      const combinedCc = Array.from(
        new Set([
          ...(automation.recipients?.slice(1) || []),
          ...(automation.ccEmails || []),
        ]),
      ).filter((e) => e !== primaryRecipient);

      // 4. Dispatch via existing MailService
      const mailResult = await this.mailService.sendEmail({
        to: primaryRecipient,
        cc: combinedCc,
        subject,
        html,
        text,
        attachments: attachments.length > 0 ? attachments : undefined,
      });

      if (!mailResult.sent) {
        const errMsg = this.sanitizeError(
          mailResult.error || 'Email delivery failed',
        );
        await this.markFailed(automation, executionId, errMsg, options.attempt);
        return {
          executionId,
          status: AutomationExecutionStatus.FAILED,
          recipientCount: mailResult.recipientCount,
          simulated: mailResult.simulated,
          message: errMsg,
        };
      }

      const finishedAt = new Date();
      const resultSummary = {
        periodLabel: report.period.label,
        totalTasks: report.taskStatistics.totalTasks,
        completedCount: completedTasks.length,
        pendingCount: pendingTasks.length,
        overdueCount: overdueTasks.length,
        simulated: mailResult.simulated,
        pdfAttached: attachments.length > 0,
      };

      await this.executionRepo.update(executionId, {
        status: AutomationExecutionStatus.SUCCESS,
        finishedAt,
        recipientCount: mailResult.recipientCount,
        resultSummary: resultSummary as any,
        errorMessage: null,
        attempt: options.attempt ?? 1,
      });

      await this.automationRepo.update(automation.id, {
        lastRunAt: finishedAt,
        lastStatus: AutomationExecutionStatus.SUCCESS,
        lastError: null,
      });

      return {
        executionId,
        status: AutomationExecutionStatus.SUCCESS,
        recipientCount: mailResult.recipientCount,
        simulated: mailResult.simulated,
        message: mailResult.simulated
          ? `Automation executed (SMTP simulation mode) for ${mailResult.recipientCount} recipient(s).`
          : `Automation executed and emailed to ${mailResult.recipientCount} recipient(s).`,
      };
    } catch (err: any) {
      const sanitized = this.sanitizeError(
        err?.message || 'Unexpected error during automation execution',
      );
      await this.markFailed(automation, executionId, sanitized, options.attempt);
      this.logger.error(
        `Automation ${automation.id} execution ${executionId} failed: ${sanitized}`,
      );
      return {
        executionId,
        status: AutomationExecutionStatus.FAILED,
        recipientCount: 0,
        simulated: false,
        message: sanitized,
      };
    }
  }

  private async fetchTaskSlices(
    workspaceId: string,
    boardId: string | null,
    startDate: Date,
    endDate: Date,
    sections: {
      completedTasks: boolean;
      pendingTasks: boolean;
      overdueTasks: boolean;
    },
  ): Promise<{
    completedTasks: DigestTaskItem[];
    pendingTasks: DigestTaskItem[];
    overdueTasks: DigestTaskItem[];
  }> {
    const colQb = this.columnRepo
      .createQueryBuilder('c')
      .innerJoin(BoardEntity, 'b', 'b.id = c.board_id')
      .select(['c.id AS id', 'c.title AS title'])
      .where('b.workspace_id = :workspaceId', { workspaceId })
      .andWhere('b.is_archived = false')
      .andWhere('c.is_archived = false');

    if (boardId) {
      colQb.andWhere('b.id = :boardId', { boardId });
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
        .where('board.workspace_id = :workspaceId', { workspaceId })
        .andWhere('board.is_archived = false')
        .andWhere('t.is_archived = false');
      if (boardId) {
        qb.andWhere('board.id = :boardId', { boardId });
      }
      return qb;
    };

    const now = new Date();

    const [completedRows, pendingRows, overdueRows] = await Promise.all([
      sections.completedTasks
        ? baseQb()
            .andWhere('t.completed_at IS NOT NULL')
            .andWhere('t.completed_at >= :startDate', { startDate })
            .andWhere('t.completed_at < :endDate', { endDate })
            .orderBy('t.completedAt', 'DESC')
            .take(MAX_DIGEST_ITEMS_PER_SECTION)
            .getMany()
        : Promise.resolve([]),
      sections.pendingTasks
        ? baseQb()
            .andWhere('t.completed_at IS NULL')
            .andWhere('t.column_id NOT IN (:...completedParam)', {
              completedParam,
            })
            .orderBy('t.dueDate', 'ASC', 'NULLS LAST')
            .addOrderBy('t.updatedAt', 'DESC')
            .take(MAX_DIGEST_ITEMS_PER_SECTION)
            .getMany()
        : Promise.resolve([]),
      sections.overdueTasks
        ? baseQb()
            .andWhere('t.completed_at IS NULL')
            .andWhere('t.column_id NOT IN (:...completedParam)', {
              completedParam,
            })
            .andWhere('t.due_date IS NOT NULL')
            .andWhere('t.due_date < :now', { now })
            .orderBy('t.dueDate', 'ASC')
            .take(MAX_DIGEST_ITEMS_PER_SECTION)
            .getMany()
        : Promise.resolve([]),
    ]);

    const toItem = (t: TaskEntity, includeOverdue = false): DigestTaskItem => {
      const daysOverdue =
        includeOverdue && t.dueDate
          ? Math.max(1, Math.floor((now.getTime() - t.dueDate.getTime()) / 86400000))
          : undefined;
      return {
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
    };
  }

  private async markFailed(
    automation: AutomationEntity,
    executionId: string,
    errorMessage: string,
    attempt = 1,
  ): Promise<void> {
    const finishedAt = new Date();
    await this.executionRepo.update(executionId, {
      status: AutomationExecutionStatus.FAILED,
      finishedAt,
      errorMessage,
      attempt,
    });
    await this.automationRepo.update(automation.id, {
      lastRunAt: finishedAt,
      lastStatus: AutomationExecutionStatus.FAILED,
      lastError: errorMessage,
    });
  }

  private sanitizeError(raw: string): string {
    return raw
      .replace(/(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '[REDACTED]')
      .replace(/([a-zA-Z0-9._-]+:[a-zA-Z0-9._-]+@)/g, '[REDACTED]@')
      .slice(0, 500);
  }
}
