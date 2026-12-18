import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { Repository } from 'typeorm';
import { z } from 'zod';
import { BoardEntity } from '../../boards/entities/board.entity';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { AutomationEntity } from '../entities/automation.entity';
import {
  AutomationActionType,
  AutomationDraftPayload,
  AutomationFrequency,
  AutomationReportSections,
  AutomationSourceMode,
  AutomationTriggerType,
  ScriptAnalysisResult,
} from '../interfaces/automation.interface';

const MAX_AUTOMATIONS_PER_USER = 25;
const MAX_AUTOMATIONS_PER_WORKSPACE = 50;
const MAX_TOTAL_RECIPIENTS = 20;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const UNSAFE_SCRIPT_RULES: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(eval|Function)\s*\(/i,
    reason: 'Dynamic code evaluation (eval / Function) is not permitted.',
  },
  {
    pattern: /\b(child_process|execSync|spawnSync|execFile|shelljs)\b/i,
    reason: 'Shell or subprocess execution is not permitted.',
  },
  {
    pattern: /\b(fs\.|readFile|writeFile|unlink|rmSync|mkdirSync)\b/i,
    reason: 'Filesystem access is not permitted.',
  },
  {
    pattern: /\bprocess\.(env|exit|kill|binding)\b/i,
    reason: 'Direct Node process or environment secret access is not permitted.',
  },
  {
    pattern: /\b(DROP\s+TABLE|TRUNCATE\s+TABLE|ALTER\s+TABLE|DELETE\s+FROM|UPDATE\s+\w+\s+SET)\b/i,
    reason: 'Destructive or raw mutating SQL statements are not permitted.',
  },
  {
    pattern: /\b(rm\s+-rf|curl\s+|wget\s+|powershell|cmd\.exe)\b/i,
    reason: 'Shell CLI commands are not permitted.',
  },
];

const DraftSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  sourceMode: z
    .nativeEnum(AutomationSourceMode)
    .default(AutomationSourceMode.NATURAL_LANGUAGE),
  actionType: z
    .nativeEnum(AutomationActionType)
    .default(AutomationActionType.SEND_PROJECT_REPORT),
  triggerType: z
    .nativeEnum(AutomationTriggerType)
    .default(AutomationTriggerType.SCHEDULED),
  frequency: z.nativeEnum(AutomationFrequency),
  executionTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'executionTime must be HH:mm (24-hour)'),
  timezone: z.string().trim().min(1).max(64),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  customDaysOfWeek: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .nullable()
    .optional(),
  customIntervalDays: z.number().int().min(1).max(90).nullable().optional(),
  startDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD')
    .nullable()
    .optional(),
  endDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD')
    .nullable()
    .optional(),
  workspaceId: z.string().uuid(),
  boardId: z.string().uuid().nullable().optional(),
  recipients: z.array(z.string().trim()).min(1).max(MAX_TOTAL_RECIPIENTS),
  ccEmails: z.array(z.string().trim()).max(MAX_TOTAL_RECIPIENTS).default([]),
  isEnabled: z.boolean().default(true),
  actionConfig: z.object({
    reportPeriod: z.nativeEnum(ReportPeriodType).default(ReportPeriodType.DAILY),
    includeSections: z
      .object({
        completedTasks: z.boolean().default(true),
        pendingTasks: z.boolean().default(true),
        overdueTasks: z.boolean().default(true),
        memberProductivity: z.boolean().default(true),
      })
      .default({
        completedTasks: true,
        pendingTasks: true,
        overdueTasks: true,
        memberProductivity: true,
      }),
    attachPdf: z.boolean().default(false),
    emailSubject: z.string().trim().min(2).max(200),
    customBodyIntro: z.string().trim().max(1500).nullable().optional(),
    customReportStartDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    customReportEndDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    analyzedScript: z
      .object({
        summary: z.string().max(600),
        originalSnippetHash: z.string().max(128),
        originalScript: z.string().max(8000).nullable().optional(),
        mappedOperations: z.array(z.string().max(120)).max(15),
      })
      .nullable()
      .optional(),
  }),
});

@Injectable()
export class AutomationValidationService {
  constructor(
    @InjectRepository(AutomationEntity)
    private readonly automationRepo: Repository<AutomationEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
  ) {}

  isValidEmail(email: string): boolean {
    return EMAIL_REGEX.test(email.trim());
  }

  assertValidTimezone(tz: string): string {
    const trimmed = (tz || '').trim();
    if (!trimmed) {
      throw new BadRequestException('Timezone is required.');
    }
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: trimmed }).format(new Date());
      return trimmed;
    } catch {
      throw new BadRequestException(
        `Invalid IANA timezone "${tz}". Use a valid identifier like "UTC", "Asia/Kolkata", or "America/New_York".`,
      );
    }
  }

  /**
   * Statically inspects a user-supplied script/pseudocode + brief description.
   * Never executes arbitrary code; maps safe intent onto approved sandboxed actions.
   */
  analyzeScript(
    script: string,
    description: string,
    expectedOutput?: string,
  ): ScriptAnalysisResult {
    const trimmedScript = (script || '').trim();
    const combined = `${trimmedScript}\n${description || ''}\n${expectedOutput || ''}`;
    const snippetHash = createHash('sha256')
      .update(trimmedScript || combined)
      .digest('hex');

    const blockedReasons: string[] = [];
    for (const rule of UNSAFE_SCRIPT_RULES) {
      if (rule.pattern.test(trimmedScript)) {
        blockedReasons.push(rule.reason);
      }
    }

    const lower = combined.toLowerCase();

    const detectedSections: AutomationReportSections = {
      completedTasks: /complete|done|finished|closed/i.test(combined) || !/pending only/i.test(lower),
      pendingTasks: /pending|open|todo|to do|backlog|in.?progress/i.test(combined) || !/completed only/i.test(lower),
      overdueTasks: /overdue|late|missed|past due|deadline/i.test(combined) || /report|progress|summary/i.test(lower),
      memberProductivity: /member|team|assignee|workload|productivity|contribution/i.test(combined) || /report|progress/i.test(lower),
    };

    const recommendedActionType =
      /report|progress|productivity|pdf|analytics/i.test(lower)
        ? AutomationActionType.SEND_PROJECT_REPORT
        : AutomationActionType.SEND_TASK_DIGEST;

    let detectedFrequency: AutomationFrequency | null = null;
    let detectedReportPeriod: ReportPeriodType | null = null;
    if (/\bdaily|every day|each day\b/i.test(lower)) {
      detectedFrequency = AutomationFrequency.DAILY;
      detectedReportPeriod = ReportPeriodType.DAILY;
    } else if (/\bweekly|every week|each week\b/i.test(lower)) {
      detectedFrequency = AutomationFrequency.WEEKLY;
      detectedReportPeriod = ReportPeriodType.WEEKLY;
    } else if (/\bmonthly|every month|each month\b/i.test(lower)) {
      detectedFrequency = AutomationFrequency.MONTHLY;
      detectedReportPeriod = ReportPeriodType.MONTHLY;
    }

    const detectedExecutionTime = this.extractTimeHint(combined);
    const detectedEmails = Array.from(
      new Set(
        (combined.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).map(
          (e) => e.toLowerCase(),
        ),
      ),
    );

    const mappedOperations: string[] = [];
    if (detectedSections.completedTasks) {
      mappedOperations.push('fetch_workspace_completed_tasks');
    }
    if (detectedSections.pendingTasks) {
      mappedOperations.push('fetch_workspace_pending_tasks');
    }
    if (detectedSections.overdueTasks) {
      mappedOperations.push('fetch_workspace_overdue_tasks');
    }
    if (detectedSections.memberProductivity) {
      mappedOperations.push('compute_member_productivity');
    }
    mappedOperations.push('format_and_send_email');

    const summary =
      blockedReasons.length > 0
        ? `Script rejected due to unsafe operations (${blockedReasons[0]}).`
        : `Mapped script & description to sandboxed action ${recommendedActionType} (${mappedOperations.join(', ')}).`;

    return {
      safe: blockedReasons.length === 0,
      blockedReasons,
      recommendedActionType,
      mappedOperations,
      detectedFrequency,
      detectedReportPeriod,
      detectedExecutionTime,
      detectedSections,
      detectedEmails,
      summary,
      snippetHash,
    };
  }

  async getWorkspaceMembership(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMemberEntity | null> {
    return this.memberRepo.findOne({
      where: { workspaceId, userId },
      relations: ['workspace'],
    });
  }

  isWorkspaceOwner(
    member: WorkspaceMemberEntity | null,
    workspace?: { ownerId?: string | null } | null,
    userId?: string,
  ): boolean {
    if (!member) return false;
    if (member.role === WorkspaceRole.OWNER) return true;
    const ownerId = workspace?.ownerId ?? member.workspace?.ownerId;
    return Boolean(ownerId && userId && ownerId === userId);
  }

  async assertWorkspaceAutomationAccess(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMemberEntity> {
    const member = await this.getWorkspaceMembership(workspaceId, userId);
    if (!member) {
      throw new ForbiddenException('You do not have access to this workspace.');
    }
    if (
      !this.isWorkspaceOwner(member, member.workspace, userId) &&
      member.role === WorkspaceRole.VIEWER
    ) {
      throw new ForbiddenException(
        'VIEWER role is read-only and cannot create or modify automations.',
      );
    }
    return member;
  }

  async assertBoardInWorkspace(
    boardId: string,
    workspaceId: string,
  ): Promise<BoardEntity> {
    const board = await this.boardRepo.findOne({
      where: { id: boardId, workspaceId, isArchived: false },
    });
    if (!board) {
      throw new NotFoundException(
        `Board "${boardId}" was not found in the selected workspace.`,
      );
    }
    return board;
  }

  async assertWorkspaceQuota(workspaceId: string): Promise<void> {
    const workspaceCount = await this.automationRepo.count({
      where: { workspaceId },
    });
    if (workspaceCount >= MAX_AUTOMATIONS_PER_WORKSPACE) {
      throw new BadRequestException(
        `Maximum limit of ${MAX_AUTOMATIONS_PER_WORKSPACE} automations per workspace reached.`,
      );
    }
  }

  async assertCreationQuotas(userId: string, workspaceId: string): Promise<void> {
    const [userCount, workspaceCount] = await Promise.all([
      this.automationRepo.count({ where: { userId } }),
      this.automationRepo.count({ where: { workspaceId } }),
    ]);

    if (userCount >= MAX_AUTOMATIONS_PER_USER) {
      throw new BadRequestException(
        `Maximum limit of ${MAX_AUTOMATIONS_PER_USER} automations per user reached.`,
      );
    }
    if (workspaceCount >= MAX_AUTOMATIONS_PER_WORKSPACE) {
      throw new BadRequestException(
        `Maximum limit of ${MAX_AUTOMATIONS_PER_WORKSPACE} automations per workspace reached.`,
      );
    }
  }

  async validateAndNormalizeDraft(
    userId: string,
    rawDraft: unknown,
    options: { checkQuotas?: boolean } = {},
  ): Promise<{
    draft: AutomationDraftPayload;
    workspaceName: string;
    boardTitle: string | null;
  }> {
    const parsed = DraftSchema.safeParse(rawDraft);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join('.') || 'config'}: ${i.message}`)
        .join('; ');
      throw new BadRequestException(`Invalid automation configuration: ${issues}`);
    }

    const data = parsed.data;
    const member = await this.assertWorkspaceAutomationAccess(
      data.workspaceId,
      userId,
    );

    if (options.checkQuotas) {
      await this.assertCreationQuotas(userId, data.workspaceId);
    }

    let boardTitle: string | null = null;
    if (data.boardId) {
      const board = await this.assertBoardInWorkspace(
        data.boardId,
        data.workspaceId,
      );
      boardTitle = board.title;
    }

    const timezone = this.assertValidTimezone(data.timezone);

    // Validate & deduplicate To and CC email lists
    const recipients = Array.from(
      new Set(data.recipients.map((e) => e.trim().toLowerCase()).filter(Boolean)),
    );
    if (recipients.length === 0) {
      throw new BadRequestException('At least one recipient email is required.');
    }
    for (const email of recipients) {
      if (!this.isValidEmail(email)) {
        throw new BadRequestException(`Invalid recipient email: "${email}"`);
      }
    }

    const recipientSet = new Set(recipients);
    const ccEmails = Array.from(
      new Set(
        (data.ccEmails || [])
          .map((e) => e.trim().toLowerCase())
          .filter((e) => Boolean(e) && !recipientSet.has(e)),
      ),
    );
    for (const email of ccEmails) {
      if (!this.isValidEmail(email)) {
        throw new BadRequestException(`Invalid CC email: "${email}"`);
      }
    }

    if (recipients.length + ccEmails.length > MAX_TOTAL_RECIPIENTS) {
      throw new BadRequestException(
        `Total recipients (To + CC) cannot exceed ${MAX_TOTAL_RECIPIENTS}.`,
      );
    }

    if (data.startDate && data.endDate && data.startDate > data.endDate) {
      throw new BadRequestException(
        'startDate must be on or before endDate.',
      );
    }

    if (data.frequency === AutomationFrequency.CUSTOM) {
      const hasDays =
        Array.isArray(data.customDaysOfWeek) && data.customDaysOfWeek.length > 0;
      const hasInterval =
        data.customIntervalDays !== null && data.customIntervalDays !== undefined;
      if (!hasDays && !hasInterval) {
        throw new BadRequestException(
          'For CUSTOM frequency, provide either customDaysOfWeek or customIntervalDays.',
        );
      }
    }

    if (data.actionConfig.reportPeriod === ReportPeriodType.CUSTOM) {
      const hasStart = Boolean(data.actionConfig.customReportStartDate);
      const hasEnd = Boolean(data.actionConfig.customReportEndDate);
      if (hasStart !== hasEnd) {
        throw new BadRequestException(
          'Both customReportStartDate and customReportEndDate must be provided together.',
        );
      }
      if (
        data.actionConfig.customReportStartDate &&
        data.actionConfig.customReportEndDate &&
        data.actionConfig.customReportStartDate >
          data.actionConfig.customReportEndDate
      ) {
        throw new BadRequestException(
          'customReportStartDate cannot be after customReportEndDate.',
        );
      }
    }

    let normalizedAnalyzedScript = data.actionConfig.analyzedScript
      ? {
          summary: data.actionConfig.analyzedScript.summary,
          originalSnippetHash:
            data.actionConfig.analyzedScript.originalSnippetHash,
          originalScript:
            data.actionConfig.analyzedScript.originalScript ?? undefined,
          mappedOperations: data.actionConfig.analyzedScript.mappedOperations,
        }
      : null;

    if (normalizedAnalyzedScript?.originalScript) {
      const check = this.analyzeScript(
        normalizedAnalyzedScript.originalScript,
        data.description || '',
      );
      if (!check.safe) {
        throw new BadRequestException(
          `Script contains prohibited operations: ${check.blockedReasons.join(' ')}`,
        );
      }
      if (normalizedAnalyzedScript.originalSnippetHash !== check.snippetHash) {
        normalizedAnalyzedScript = {
          ...normalizedAnalyzedScript,
          originalSnippetHash: check.snippetHash,
          mappedOperations:
            normalizedAnalyzedScript.mappedOperations.length > 0
              ? normalizedAnalyzedScript.mappedOperations
              : check.mappedOperations,
        };
      }
    }

    const normalizedDraft: AutomationDraftPayload = {
      name: data.name,
      description: data.description ?? null,
      sourceMode: data.sourceMode,
      actionType: data.actionType,
      triggerType: data.triggerType,
      frequency: data.frequency,
      executionTime: data.executionTime,
      timezone,
      dayOfWeek:
        data.frequency === AutomationFrequency.WEEKLY
          ? data.dayOfWeek ?? 1
          : null,
      dayOfMonth:
        data.frequency === AutomationFrequency.MONTHLY
          ? data.dayOfMonth ?? 1
          : null,
      customDaysOfWeek:
        data.frequency === AutomationFrequency.CUSTOM &&
        data.customDaysOfWeek?.length
          ? Array.from(new Set(data.customDaysOfWeek)).sort((a, b) => a - b)
          : null,
      customIntervalDays:
        data.frequency === AutomationFrequency.CUSTOM &&
        !data.customDaysOfWeek?.length
          ? data.customIntervalDays ?? 1
          : null,
      startDate: data.startDate ?? null,
      endDate: data.endDate ?? null,
      workspaceId: data.workspaceId,
      boardId: data.boardId ?? null,
      recipients,
      ccEmails,
      isEnabled: data.isEnabled,
      actionConfig: {
        reportPeriod: data.actionConfig.reportPeriod,
        includeSections: data.actionConfig.includeSections,
        attachPdf: Boolean(data.actionConfig.attachPdf),
        emailSubject: data.actionConfig.emailSubject,
        customBodyIntro: data.actionConfig.customBodyIntro ?? null,
        customReportStartDate: data.actionConfig.customReportStartDate ?? null,
        customReportEndDate: data.actionConfig.customReportEndDate ?? null,
        analyzedScript: normalizedAnalyzedScript,
      },
    };

    return {
      draft: normalizedDraft,
      workspaceName: member.workspace?.name || 'Workspace',
      boardTitle,
    };
  }

  private extractTimeHint(text: string): string | null {
    const amPmMatch = text.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
    if (amPmMatch) {
      let hour = parseInt(amPmMatch[1], 10);
      const minute = parseInt(amPmMatch[2] || '0', 10);
      const meridiem = amPmMatch[3].toLowerCase();
      if (meridiem === 'pm' && hour < 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
      return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    }

    const hhMmMatch = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (hhMmMatch) {
      return `${String(parseInt(hhMmMatch[1], 10)).padStart(2, '0')}:${hhMmMatch[2]}`;
    }

    return null;
  }
}
