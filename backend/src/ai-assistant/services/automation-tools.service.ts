import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { AutomationsService } from '../../automations/automations.service';
import {
  AutomationActionType,
  AutomationDraftPayload,
  AutomationFrequency,
  AutomationSourceMode,
  AutomationTriggerType,
} from '../../automations/interfaces/automation.interface';
import { AutomationValidationService } from '../../automations/services/automation-validation.service';
import { computeAutomationNextRunAt } from '../../automations/utils/automation-schedule.util';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import {
  AiExecutionContext,
  AiPendingActionPreview,
  AiToolExecutionStatus,
} from '../interfaces/ai-assistant.interface';

export interface PrepareAutomationToolArgs {
  name: string;
  description?: string;
  sourceMode?: AutomationSourceMode;
  actionType?: AutomationActionType;
  frequency: AutomationFrequency;
  executionTime: string;
  timezone: string;
  dayOfWeek?: number;
  dayOfMonth?: number;
  customDaysOfWeek?: number[];
  customIntervalDays?: number;
  startDate?: string;
  endDate?: string;
  boardId?: string;
  recipients: string[];
  ccEmails?: string[];
  reportPeriod?: ReportPeriodType;
  includeCompletedTasks?: boolean;
  includePendingTasks?: boolean;
  includeOverdueTasks?: boolean;
  includeMemberProductivity?: boolean;
  attachPdf?: boolean;
  emailSubject?: string;
  customBodyIntro?: string;
  customReportStartDate?: string;
  customReportEndDate?: string;
  analyzedScriptSummary?: string;
  analyzedScriptHash?: string;
  analyzedScriptCode?: string;
  mappedOperations?: string[];
  isEnabled?: boolean;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

@Injectable()
export class AutomationToolsService {
  constructor(
    private readonly validationService: AutomationValidationService,
    private readonly automationsService: AutomationsService,
  ) {}

  async analyzeScript(
    ctx: AiExecutionContext,
    args: { script: string; description: string; expectedOutput?: string },
  ) {
    this.assertCanAutomate(ctx);
    const analysis = this.validationService.analyzeScript(
      args.script,
      args.description,
      args.expectedOutput,
    );

    const missingFields: string[] = [];
    if (!analysis.detectedFrequency) missingFields.push('frequency');
    if (!analysis.detectedExecutionTime) missingFields.push('executionTime');
    if (analysis.detectedEmails.length === 0) missingFields.push('recipients');
    missingFields.push('timezone');

    return {
      ...analysis,
      missingFields,
      sandboxPolicy:
        'Arbitrary scripts are never executed directly. Approved intent is executed safely via KanbanSync sandboxed automation actions.',
    };
  }

  async listWorkspaceAutomations(ctx: AiExecutionContext) {
    if (!ctx.workspaceId) {
      throw new BadRequestException('Select a workspace first.');
    }
    const items = await this.automationsService.listUserAutomations(
      ctx.userId,
      ctx.workspaceId,
    );
    return {
      count: items.length,
      automations: items.map((a) => ({
        id: a.id,
        name: a.name,
        actionType: a.actionType,
        frequency: a.frequency,
        executionTime: a.executionTime,
        timezone: a.timezone,
        recipients: a.recipients,
        ccEmails: a.ccEmails,
        isEnabled: a.isEnabled,
        nextRunAt: a.nextRunAt ? a.nextRunAt.toISOString() : null,
        lastRunAt: a.lastRunAt ? a.lastRunAt.toISOString() : null,
        lastStatus: a.lastStatus,
      })),
    };
  }

  async buildCreateAutomationPreview(
    ctx: AiExecutionContext,
    args: PrepareAutomationToolArgs,
    executionId: string,
    expiresAt: Date,
  ): Promise<AiPendingActionPreview> {
    const workspaceId = this.assertCanAutomate(ctx);
    const draftInput = this.toDraftPayload(workspaceId, args);

    const { draft, workspaceName, boardTitle } =
      await this.validationService.validateAndNormalizeDraft(
        ctx.userId,
        draftInput,
        { checkQuotas: true },
      );

    const nextRunAt = draft.isEnabled
      ? computeAutomationNextRunAt({
          frequency: draft.frequency,
          executionTime: draft.executionTime,
          timezone: draft.timezone,
          dayOfWeek: draft.dayOfWeek,
          dayOfMonth: draft.dayOfMonth,
          customDaysOfWeek: draft.customDaysOfWeek,
          customIntervalDays: draft.customIntervalDays,
          startDate: draft.startDate,
          endDate: draft.endDate,
        })
      : null;

    const includedSections = [
      draft.actionConfig.includeSections.completedTasks ? 'Completed tasks' : null,
      draft.actionConfig.includeSections.pendingTasks ? 'Pending tasks' : null,
      draft.actionConfig.includeSections.overdueTasks ? 'Overdue tasks' : null,
      draft.actionConfig.includeSections.memberProductivity
        ? 'Member-wise productivity'
        : null,
    ].filter(Boolean) as string[];

    const details: Record<string, string | string[] | null | undefined> = {
      Automation: draft.name,
      Workspace: workspaceName,
      Board: boardTitle || 'All Boards',
      Action:
        draft.actionType === AutomationActionType.SEND_PROJECT_REPORT
          ? 'Project Progress Report Email'
          : 'Workspace Task Digest Email',
      Schedule: this.describeSchedule(draft),
      Timezone: draft.timezone,
      'Email To': draft.recipients,
      CC: draft.ccEmails.length > 0 ? draft.ccEmails : ['None'],
      'Email Subject': draft.actionConfig.emailSubject,
      Includes:
        includedSections.length > 0 ? includedSections : ['Summary overview'],
      'PDF Attachment': draft.actionConfig.attachPdf ? 'Yes' : 'No',
      Status: draft.isEnabled ? 'Enabled upon confirmation' : 'Paused',
      'First Run': nextRunAt ? nextRunAt.toISOString() : 'Not scheduled',
    };

    if (draft.startDate || draft.endDate) {
      details['Active Window'] = `${draft.startDate || 'Now'} to ${draft.endDate || 'Ongoing'}`;
    }

    return {
      executionId,
      toolName: 'prepare_automation',
      actionTitle: `Create Automation: "${draft.name}"`,
      summary: `${this.describeSchedule(draft)} (${draft.timezone}) → ${draft.recipients.join(', ')}`,
      workspaceId,
      workspaceName,
      details,
      status: AiToolExecutionStatus.PENDING_CONFIRMATION,
      expiresAt: expiresAt.toISOString(),
      automationDraft: draft,
      nextRunAt: nextRunAt ? nextRunAt.toISOString() : null,
    };
  }

  async executeCreateAutomation(
    ctx: AiExecutionContext,
    args: PrepareAutomationToolArgs,
  ) {
    const workspaceId = this.assertCanAutomate(ctx);
    const draftInput = this.toDraftPayload(workspaceId, args);
    const saved = await this.automationsService.createFromDraft(
      ctx.userId,
      draftInput,
      ctx.conversationId,
    );

    return {
      automationId: saved.id,
      name: saved.name,
      workspaceId: saved.workspaceId,
      workspaceName: saved.workspace?.name || ctx.workspaceName || 'Workspace',
      isEnabled: saved.isEnabled,
      frequency: saved.frequency,
      executionTime: saved.executionTime,
      timezone: saved.timezone,
      nextRunAt: saved.nextRunAt ? saved.nextRunAt.toISOString() : null,
      link: `/automations?id=${saved.id}`,
    };
  }

  private assertCanAutomate(ctx: AiExecutionContext): string {
    if (!ctx.workspaceId) {
      throw new BadRequestException(
        'A workspace must be selected to create automations.',
      );
    }
    if (!ctx.workspaceRole || ctx.workspaceRole === WorkspaceRole.VIEWER) {
      throw new ForbiddenException(
        'Your workspace role (VIEWER) is read-only and cannot create automations.',
      );
    }
    return ctx.workspaceId;
  }

  private toDraftPayload(
    workspaceId: string,
    args: PrepareAutomationToolArgs,
  ): AutomationDraftPayload {
    const defaultPeriod =
      args.frequency === AutomationFrequency.WEEKLY
        ? ReportPeriodType.WEEKLY
        : args.frequency === AutomationFrequency.MONTHLY
          ? ReportPeriodType.MONTHLY
          : ReportPeriodType.DAILY;

    const reportPeriod = args.reportPeriod || defaultPeriod;

    return {
      name: args.name,
      description: args.description ?? null,
      sourceMode: args.sourceMode ?? AutomationSourceMode.NATURAL_LANGUAGE,
      actionType: args.actionType ?? AutomationActionType.SEND_PROJECT_REPORT,
      triggerType: AutomationTriggerType.SCHEDULED,
      frequency: args.frequency,
      executionTime: args.executionTime,
      timezone: args.timezone,
      dayOfWeek: args.dayOfWeek ?? null,
      dayOfMonth: args.dayOfMonth ?? null,
      customDaysOfWeek: args.customDaysOfWeek ?? null,
      customIntervalDays: args.customIntervalDays ?? null,
      startDate: args.startDate ?? null,
      endDate: args.endDate ?? null,
      workspaceId,
      boardId: args.boardId ?? null,
      recipients: args.recipients,
      ccEmails: args.ccEmails ?? [],
      isEnabled: args.isEnabled ?? true,
      actionConfig: {
        reportPeriod,
        includeSections: {
          completedTasks: args.includeCompletedTasks ?? true,
          pendingTasks: args.includePendingTasks ?? true,
          overdueTasks: args.includeOverdueTasks ?? true,
          memberProductivity: args.includeMemberProductivity ?? true,
        },
        attachPdf: Boolean(args.attachPdf),
        emailSubject: args.emailSubject?.trim() || `${args.name} — KanbanSync`,
        customBodyIntro: args.customBodyIntro ?? null,
        customReportStartDate: args.customReportStartDate ?? null,
        customReportEndDate: args.customReportEndDate ?? null,
        analyzedScript: args.analyzedScriptSummary
          ? {
              summary: args.analyzedScriptSummary,
              originalSnippetHash: args.analyzedScriptHash || 'analyzed',
              originalScript: args.analyzedScriptCode,
              mappedOperations: args.mappedOperations || [],
            }
          : null,
      },
    };
  }

  private describeSchedule(draft: AutomationDraftPayload): string {
    if (draft.frequency === AutomationFrequency.DAILY) {
      return `Every day at ${draft.executionTime}`;
    }
    if (draft.frequency === AutomationFrequency.WEEKLY) {
      const day = WEEKDAY_NAMES[draft.dayOfWeek ?? 1] || 'Mon';
      return `Every ${day} at ${draft.executionTime}`;
    }
    if (draft.frequency === AutomationFrequency.MONTHLY) {
      return `Monthly (day ${draft.dayOfMonth ?? 1}) at ${draft.executionTime}`;
    }
    if (draft.customDaysOfWeek?.length) {
      const days = draft.customDaysOfWeek
        .map((d) => WEEKDAY_NAMES[d])
        .filter(Boolean)
        .join(', ');
      return `Every ${days} at ${draft.executionTime}`;
    }
    return `Every ${draft.customIntervalDays ?? 1} day(s) at ${draft.executionTime}`;
  }
}
