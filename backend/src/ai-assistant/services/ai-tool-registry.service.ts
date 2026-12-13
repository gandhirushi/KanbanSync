import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { z } from 'zod';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import { TaskPriority } from '../../shared/enums/task-priority.enum';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import {
  AutomationActionType,
  AutomationFrequency,
  AutomationSourceMode,
} from '../../automations/interfaces/automation.interface';
import { AiToolExecutionEntity } from '../entities/ai-tool-execution.entity';
import {
  AiCitation,
  AiExecutionContext,
  AiPendingActionPreview,
  AiToolDefinition,
  AiToolExecutionStatus,
} from '../interfaces/ai-assistant.interface';
import {
  AutomationToolsService,
  PrepareAutomationToolArgs,
} from './automation-tools.service';
import {
  CreateTaskToolArgs,
  ProjectActionToolsService,
  UpdateTaskToolArgs,
} from './project-action-tools.service';
import { ProjectAnalyticsToolsService } from './project-analytics-tools.service';
import { WebSearchService } from './web-search.service';

interface RegisteredTool<T extends z.ZodTypeAny = z.ZodTypeAny> {
  definition: AiToolDefinition;
  schema: T;
  execute?: (ctx: AiExecutionContext, args: z.infer<T>) => Promise<any>;
  buildPreview?: (
    ctx: AiExecutionContext,
    args: z.infer<T>,
    executionId: string,
    expiresAt: Date,
  ) => Promise<AiPendingActionPreview>;
  executeConfirmed?: (ctx: AiExecutionContext, args: z.infer<T>) => Promise<any>;
}

export interface ToolDispatchResult {
  ok: boolean;
  requiresConfirmation?: boolean;
  pendingAction?: AiPendingActionPreview;
  citations?: AiCitation[];
  output: Record<string, any>;
  summary?: string;
}

const CONFIRMATION_TTL_MS = 15 * 60 * 1000;

@Injectable()
export class AiToolRegistryService {
  private readonly logger = new Logger(AiToolRegistryService.name);
  private readonly tools = new Map<string, RegisteredTool<any>>();

  constructor(
    @InjectRepository(AiToolExecutionEntity)
    private readonly executionRepo: Repository<AiToolExecutionEntity>,
    private readonly analyticsTools: ProjectAnalyticsToolsService,
    private readonly actionTools: ProjectActionToolsService,
    private readonly webSearchService: WebSearchService,
    private readonly automationTools: AutomationToolsService,
  ) {
    this.registerAllTools();
  }

  getDefinitionsForContext(ctx: AiExecutionContext): AiToolDefinition[] {
    const out: AiToolDefinition[] = [];
    for (const tool of this.tools.values()) {
      const def = tool.definition;
      if (def.requiresWorkspace && !ctx.workspaceId) continue;
      if (
        def.allowedRoles &&
        (!ctx.workspaceRole || !def.allowedRoles.includes(ctx.workspaceRole))
      ) {
        continue;
      }
      if (def.name === 'web_search' && !this.webSearchService.isConfigured()) {
        continue;
      }
      out.push(def);
    }
    return out;
  }

  getToolLabel(toolName: string): string {
    return this.tools.get(toolName)?.definition.statusLabel || `Running ${toolName}...`;
  }

  async dispatchToolCall(
    ctx: AiExecutionContext,
    toolName: string,
    rawArguments: Record<string, any>,
  ): Promise<ToolDispatchResult> {
    const tool = this.tools.get(toolName);
    if (!tool) {
      return {
        ok: false,
        output: { error: `Unknown tool "${toolName}".` },
      };
    }

    if (tool.definition.requiresWorkspace && !ctx.workspaceId) {
      return {
        ok: false,
        output: {
          error:
            'No workspace is selected in this conversation. Ask the user to select a workspace in the AI Assistant header/sidebar.',
        },
      };
    }

    if (
      tool.definition.allowedRoles &&
      (!ctx.workspaceRole || !tool.definition.allowedRoles.includes(ctx.workspaceRole))
    ) {
      return {
        ok: false,
        output: {
          error: `Permission denied. Your workspace role (${ctx.workspaceRole || 'NONE'}) cannot run "${toolName}".`,
        },
      };
    }

    const parsed = tool.schema.safeParse(rawArguments || {});
    if (!parsed.success) {
      return {
        ok: false,
        output: {
          error: 'Invalid tool arguments',
          issues: parsed.error.issues.map(
            (i: any) => `${i.path.join('.')}: ${i.message}`,
          ),
        },
      };
    }

    const args = parsed.data as Record<string, any>;
    const startedAt = Date.now();

    // Mutating tools require explicit user confirmation before executing
    if (tool.definition.requiresConfirmation && tool.buildPreview) {
      const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
      const execEntity = this.executionRepo.create({
        conversationId: ctx.conversationId,
        userId: ctx.userId,
        workspaceId: ctx.workspaceId,
        toolName,
        argumentsJson: args,
        status: AiToolExecutionStatus.PENDING_CONFIRMATION,
        expiresAt,
      });
      const savedExec = await this.executionRepo.save(execEntity);

      try {
        const preview = await tool.buildPreview(
          ctx,
          args,
          savedExec.id,
          expiresAt,
        );
        return {
          ok: true,
          requiresConfirmation: true,
          pendingAction: preview,
          summary: preview.summary,
          output: {
            status: 'PENDING_CONFIRMATION',
            executionId: savedExec.id,
            summary: preview.summary,
            instruction:
              'Tell the user clearly what action is prepared and ask them to click Confirm or Cancel in the confirmation card below.',
          },
        };
      } catch (err: any) {
        savedExec.status = AiToolExecutionStatus.FAILED;
        savedExec.errorMessage = err?.message || 'Failed to prepare action';
        savedExec.durationMs = Date.now() - startedAt;
        await this.executionRepo.save(savedExec);
        return {
          ok: false,
          output: { error: savedExec.errorMessage },
        };
      }
    }

    // Immediate read / web_search execution
    const execEntity = this.executionRepo.create({
      conversationId: ctx.conversationId,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      toolName,
      argumentsJson: args,
      status: AiToolExecutionStatus.EXECUTED,
      executedAt: new Date(),
    });

    try {
      const result = await tool.execute!(ctx, args);
      const durationMs = Date.now() - startedAt;
      execEntity.durationMs = durationMs;
      execEntity.resultSummary = this.compactResultSummary(toolName, result);
      await this.executionRepo.save(execEntity);

      const citations: AiCitation[] | undefined =
        toolName === 'web_search' && Array.isArray(result?.results)
          ? result.results
          : undefined;

      return {
        ok: true,
        citations,
        summary: execEntity.resultSummary?.note,
        output: result,
      };
    } catch (err: any) {
      const durationMs = Date.now() - startedAt;
      execEntity.status = AiToolExecutionStatus.FAILED;
      execEntity.errorMessage = err?.message || 'Tool execution failed';
      execEntity.durationMs = durationMs;
      await this.executionRepo.save(execEntity);

      this.logger.warn(`Tool "${toolName}" failed: ${execEntity.errorMessage}`);
      return {
        ok: false,
        output: { error: execEntity.errorMessage },
      };
    }
  }

  async confirmExecution(
    executionId: string,
    ctx: AiExecutionContext,
  ): Promise<{
    execution: AiToolExecutionEntity;
    result: Record<string, any>;
    preview: AiPendingActionPreview;
  }> {
    const exec = await this.executionRepo.findOne({
      where: { id: executionId },
    });
    if (!exec) {
      throw new NotFoundException('Pending action not found.');
    }
    if (exec.userId !== ctx.userId) {
      throw new ForbiddenException('You do not own this action.');
    }
    if (exec.status !== AiToolExecutionStatus.PENDING_CONFIRMATION) {
      throw new ConflictException(
        `Action is already in status "${exec.status}".`,
      );
    }
    if (exec.expiresAt && exec.expiresAt.getTime() < Date.now()) {
      exec.status = AiToolExecutionStatus.EXPIRED;
      await this.executionRepo.save(exec);
      throw new BadRequestException(
        'This confirmation request expired. Please ask the assistant again.',
      );
    }

    const tool = this.tools.get(exec.toolName);
    if (!tool || !tool.executeConfirmed || !tool.buildPreview) {
      throw new BadRequestException(`Unsupported action tool "${exec.toolName}".`);
    }

    const scopedCtx: AiExecutionContext = {
      ...ctx,
      workspaceId: exec.workspaceId,
    };

    if (
      tool.definition.allowedRoles &&
      (!scopedCtx.workspaceRole ||
        !tool.definition.allowedRoles.includes(scopedCtx.workspaceRole))
    ) {
      throw new ForbiddenException(
        `Your current workspace role (${scopedCtx.workspaceRole || 'NONE'}) cannot confirm this action.`,
      );
    }

    const parsed = tool.schema.safeParse(exec.argumentsJson || {});
    if (!parsed.success) {
      throw new BadRequestException('Stored action arguments are invalid.');
    }

    const startedAt = Date.now();
    exec.status = AiToolExecutionStatus.CONFIRMED;
    exec.confirmedAt = new Date();
    await this.executionRepo.save(exec);

    try {
      const preview = await tool.buildPreview(
        scopedCtx,
        parsed.data,
        exec.id,
        exec.expiresAt || new Date(),
      );
      const result = await tool.executeConfirmed(scopedCtx, parsed.data);
      exec.status = AiToolExecutionStatus.EXECUTED;
      exec.executedAt = new Date();
      exec.durationMs = Date.now() - startedAt;
      exec.resultSummary = result;
      await this.executionRepo.save(exec);

      return {
        execution: exec,
        result,
        preview: { ...preview, status: AiToolExecutionStatus.EXECUTED },
      };
    } catch (err: any) {
      exec.status = AiToolExecutionStatus.FAILED;
      exec.errorMessage = err?.message || 'Action execution failed';
      exec.durationMs = Date.now() - startedAt;
      await this.executionRepo.save(exec);
      throw err;
    }
  }

  async rejectExecution(
    executionId: string,
    userId: string,
  ): Promise<AiToolExecutionEntity> {
    const exec = await this.executionRepo.findOne({
      where: { id: executionId },
    });
    if (!exec) {
      throw new NotFoundException('Pending action not found.');
    }
    if (exec.userId !== userId) {
      throw new ForbiddenException('You do not own this action.');
    }
    if (exec.status !== AiToolExecutionStatus.PENDING_CONFIRMATION) {
      throw new ConflictException(
        `Action is already in status "${exec.status}".`,
      );
    }

    exec.status = AiToolExecutionStatus.REJECTED;
    return this.executionRepo.save(exec);
  }

  async getExecutionsByIds(ids: string[]): Promise<Map<string, AiToolExecutionEntity>> {
    const map = new Map<string, AiToolExecutionEntity>();
    if (ids.length === 0) return map;
    const rows = await this.executionRepo
      .createQueryBuilder('e')
      .where('e.id IN (:...ids)', { ids })
      .getMany();
    for (const row of rows) {
      map.set(row.id, row);
    }
    return map;
  }

  private registerAllTools(): void {
    const register = <T extends z.ZodTypeAny>(
      name: string,
      description: string,
      statusLabel: string,
      schema: T,
      options: {
        requiresWorkspace: boolean;
        requiresConfirmation?: boolean;
        allowedRoles?: WorkspaceRole[];
        execute?: (ctx: AiExecutionContext, args: z.infer<T>) => Promise<any>;
        buildPreview?: (
          ctx: AiExecutionContext,
          args: z.infer<T>,
          executionId: string,
          expiresAt: Date,
        ) => Promise<AiPendingActionPreview>;
        executeConfirmed?: (ctx: AiExecutionContext, args: z.infer<T>) => Promise<any>;
      },
    ) => {
      this.tools.set(name, {
        definition: {
          name,
          description,
          statusLabel,
          parametersJsonSchema: z.toJSONSchema(schema) as Record<string, any>,
          requiresWorkspace: options.requiresWorkspace,
          requiresConfirmation: Boolean(options.requiresConfirmation),
          allowedRoles: options.allowedRoles,
        },
        schema,
        execute: options.execute as any,
        buildPreview: options.buildPreview as any,
        executeConfirmed: options.executeConfirmed as any,
      });
    };

    register(
      'get_workspace_overview',
      'Get the active workspace overview including boards, columns (with IDs), workspace members (with userIds), and high-level open/completed/overdue task counts. Call this first when you need boardId, columnId, or member userIds.',
      'Reading workspace overview...',
      z.object({}),
      {
        requiresWorkspace: true,
        execute: (ctx) => this.analyticsTools.getWorkspaceOverview(ctx),
      },
    );

    register(
      'query_tasks',
      'Search and filter tasks in the active workspace from PostgreSQL. Use for questions about overdue tasks, tasks completed today/this week/this month, tasks assigned to a specific member, or finding a specific task.',
      'Querying workspace tasks...',
      z.object({
        search: z
          .string()
          .max(120)
          .optional()
          .describe('Keyword to match task title or description'),
        boardId: z.string().uuid().optional().describe('Optional board UUID filter'),
        columnId: z.string().uuid().optional().describe('Optional column UUID filter'),
        assigneeQuery: z
          .string()
          .max(120)
          .optional()
          .describe('Member name, email, or UUID to filter assigned tasks'),
        statusFilter: z
          .enum(['all', 'open', 'completed', 'overdue', 'pending', 'in_progress'])
          .optional()
          .describe('Filter by task completion/overdue/column status'),
        priority: z
          .nativeEnum(TaskPriority)
          .optional()
          .describe('Filter by priority (LOW, MEDIUM, HIGH, URGENT)'),
        completedPeriod: z
          .enum(['today', 'this_week', 'this_month'])
          .optional()
          .describe('Filter tasks completed within today, this_week, or this_month'),
        limit: z.number().int().min(1).max(40).optional(),
      }),
      {
        requiresWorkspace: true,
        execute: (ctx, args) => this.analyticsTools.queryTasks(ctx, args),
      },
    );

    register(
      'get_team_workload',
      'Get exact pending, in-progress, overdue, and weekly completed task counts for each member in the workspace. Use for questions like "Which member has the most pending tasks?" or "Retrieve team productivity information".',
      'Analyzing team workload...',
      z.object({
        boardId: z.string().uuid().optional().describe('Optional board UUID filter'),
      }),
      {
        requiresWorkspace: true,
        execute: (ctx, args) => this.analyticsTools.getTeamWorkload(ctx, args),
      },
    );

    register(
      'get_workspace_activity',
      'Retrieve recent task moves, creations, assignments, and comments in the active workspace.',
      'Fetching recent workspace activity...',
      z.object({
        days: z.number().int().min(1).max(30).optional(),
        boardId: z.string().uuid().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
      {
        requiresWorkspace: true,
        execute: (ctx, args) => this.analyticsTools.getWorkspaceActivity(ctx, args),
      },
    );

    register(
      'generate_project_report',
      'Generate structured analytics metrics for the active workspace across DAILY, WEEKLY, MONTHLY, or CUSTOM periods.',
      'Generating project report...',
      z.object({
        period: z.nativeEnum(ReportPeriodType).optional(),
        boardId: z.string().uuid().optional(),
        referenceDate: z.string().optional().describe('YYYY-MM-DD'),
        startDate: z.string().optional().describe('YYYY-MM-DD for CUSTOM'),
        endDate: z.string().optional().describe('YYYY-MM-DD for CUSTOM'),
      }),
      {
        requiresWorkspace: true,
        execute: (ctx, args) => this.analyticsTools.generateProjectReport(ctx, args),
      },
    );

    register(
      'web_search',
      'Search external websites for current news, latest AI/technology developments, documentation, or live comparisons. Always cite returned source names, URLs, and publication dates.',
      'Searching external websites...',
      z.object({
        query: z.string().min(2).max(300).describe('Focused search query'),
        topic: z
          .enum(['general', 'news'])
          .optional()
          .describe('Use "news" for today’s top stories or recent announcements'),
        maxResults: z.number().int().min(1).max(8).optional(),
      }),
      {
        requiresWorkspace: false,
        execute: (ctx, args) => this.webSearchService.search(args),
      },
    );

    register(
      'create_task',
      'Propose creating a new Kanban task. Requires user confirmation in UI before saving. Call get_workspace_overview first to get valid boardId, columnId, and member userIds.',
      'Preparing task creation...',
      z.object({
        boardId: z.string().uuid(),
        columnId: z.string().uuid(),
        title: z.string().min(1).max(200),
        description: z.string().max(4000).optional(),
        priority: z.nativeEnum(TaskPriority).optional(),
        dueDate: z.string().optional().describe('ISO-8601 date string'),
        assigneeIds: z.array(z.string().uuid()).max(10).optional(),
      }),
      {
        requiresWorkspace: true,
        requiresConfirmation: true,
        allowedRoles: [
          WorkspaceRole.OWNER,
          WorkspaceRole.ADMIN,
          WorkspaceRole.MEMBER,
        ],
        buildPreview: (ctx, args, executionId, expiresAt) =>
          this.actionTools.buildCreateTaskPreview(
            ctx,
            args as CreateTaskToolArgs,
            executionId,
            expiresAt,
          ),
        executeConfirmed: (ctx, args) =>
          this.actionTools.executeCreateTask(ctx, args as CreateTaskToolArgs),
      },
    );

    register(
      'update_task',
      'Propose updating or moving an existing Kanban task (title, description, priority, dueDate, columnId, assignees, or archive). Requires user confirmation in UI before applying. Call query_tasks first to find the exact taskId.',
      'Preparing task update...',
      z.object({
        taskId: z.string().uuid(),
        title: z.string().min(1).max(200).optional(),
        description: z.string().max(4000).optional(),
        priority: z.nativeEnum(TaskPriority).optional(),
        dueDate: z.string().nullable().optional().describe('ISO-8601 date string or null to clear'),
        columnId: z.string().uuid().optional(),
        assigneeIds: z.array(z.string().uuid()).max(10).optional(),
        isArchived: z.boolean().optional(),
      }),
      {
        requiresWorkspace: true,
        requiresConfirmation: true,
        allowedRoles: [
          WorkspaceRole.OWNER,
          WorkspaceRole.ADMIN,
          WorkspaceRole.MEMBER,
        ],
        buildPreview: (ctx, args, executionId, expiresAt) =>
          this.actionTools.buildUpdateTaskPreview(
            ctx,
            args as UpdateTaskToolArgs,
            executionId,
            expiresAt,
          ),
        executeConfirmed: (ctx, args) =>
          this.actionTools.executeUpdateTask(ctx, args as UpdateTaskToolArgs),
      },
    );

    register(
      'analyze_automation_script',
      'Statically analyze and validate a user-supplied automation script and description, mapping safe intent to approved KanbanSync sandboxed actions without executing arbitrary code.',
      'Analyzing automation script safely...',
      z.object({
        script: z.string().min(5).max(8000),
        description: z.string().min(3).max(1500),
        expectedOutput: z.string().max(600).optional(),
      }),
      {
        requiresWorkspace: true,
        allowedRoles: [
          WorkspaceRole.OWNER,
          WorkspaceRole.ADMIN,
          WorkspaceRole.MEMBER,
        ],
        execute: (ctx, args) => this.automationTools.analyzeScript(ctx, args),
      },
    );

    register(
      'list_workspace_automations',
      'List scheduled automations owned by the current user in the active workspace.',
      'Loading workspace automations...',
      z.object({}),
      {
        requiresWorkspace: true,
        execute: (ctx) => this.automationTools.listWorkspaceAutomations(ctx),
      },
    );

    register(
      'prepare_automation',
      'Validate and prepare a complete scheduled automation configuration for user preview and approval. Call ONLY after collecting all required details (name, schedule frequency, executionTime HH:mm, IANA timezone, at least one valid recipient email, and included sections).',
      'Preparing automation preview...',
      z.object({
        name: z.string().min(2).max(120),
        description: z.string().max(1000).optional(),
        sourceMode: z.nativeEnum(AutomationSourceMode).optional(),
        actionType: z
          .enum([
            AutomationActionType.SEND_PROJECT_REPORT,
            AutomationActionType.SEND_TASK_DIGEST,
          ])
          .optional(),
        frequency: z.enum([
          AutomationFrequency.DAILY,
          AutomationFrequency.WEEKLY,
          AutomationFrequency.MONTHLY,
          AutomationFrequency.CUSTOM,
        ]),
        executionTime: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be 24-hour HH:mm'),
        timezone: z.string().min(1).max(64),
        dayOfWeek: z.number().int().min(0).max(6).optional(),
        dayOfMonth: z.number().int().min(1).max(31).optional(),
        customDaysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
        customIntervalDays: z.number().int().min(1).max(90).optional(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        boardId: z.string().uuid().optional(),
        recipients: z.array(z.string().email()).min(1).max(20),
        ccEmails: z.array(z.string().email()).max(20).optional(),
        reportPeriod: z.nativeEnum(ReportPeriodType).optional(),
        includeCompletedTasks: z.boolean().optional(),
        includePendingTasks: z.boolean().optional(),
        includeOverdueTasks: z.boolean().optional(),
        includeMemberProductivity: z.boolean().optional(),
        attachPdf: z.boolean().optional(),
        emailSubject: z.string().min(2).max(200).optional(),
        customBodyIntro: z.string().max(1500).optional(),
        customReportStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        customReportEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        analyzedScriptSummary: z.string().max(600).optional(),
        analyzedScriptHash: z.string().max(128).optional(),
        analyzedScriptCode: z.string().max(8000).optional(),
        mappedOperations: z.array(z.string().max(120)).max(15).optional(),
        isEnabled: z.boolean().optional(),
      }),
      {
        requiresWorkspace: true,
        requiresConfirmation: true,
        allowedRoles: [
          WorkspaceRole.OWNER,
          WorkspaceRole.ADMIN,
          WorkspaceRole.MEMBER,
        ],
        buildPreview: (ctx, args, executionId, expiresAt) =>
          this.automationTools.buildCreateAutomationPreview(
            ctx,
            args as PrepareAutomationToolArgs,
            executionId,
            expiresAt,
          ),
        executeConfirmed: (ctx, args) =>
          this.automationTools.executeCreateAutomation(
            ctx,
            args as PrepareAutomationToolArgs,
          ),
      },
    );
  }

  private compactResultSummary(
    toolName: string,
    result: any,
  ): Record<string, any> {
    if (!result || typeof result !== 'object') return { note: 'Completed' };
    if (toolName === 'web_search') {
      return {
        note: `Found ${Array.isArray(result.results) ? result.results.length : 0} web sources`,
      };
    }
    if (toolName === 'query_tasks') {
      return {
        note: `Matched ${result.totalMatching ?? 0} tasks (returned ${result.returnedCount ?? 0})`,
      };
    }
    if (toolName === 'get_team_workload') {
      return {
        note: `Analyzed ${Array.isArray(result.members) ? result.members.length : 0} team members`,
      };
    }
    return { note: `Executed ${toolName}` };
  }
}
