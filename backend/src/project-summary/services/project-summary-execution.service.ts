import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AutomationExecutionEntity } from '../../automations/entities/automation-execution.entity';
import { AutomationEntity } from '../../automations/entities/automation.entity';
import {
  AutomationActionType,
  AutomationExecutionStatus,
  AutomationExecutionTriggerSource,
} from '../../automations/interfaces/automation.interface';
import { AutomationExecutionService } from '../../automations/services/automation-execution.service';
import { BoardEntity } from '../../boards/entities/board.entity';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import {
  CodebaseAnalysisPayload,
  ExternalResearchPayload,
  GeneratedProjectSummaryResult,
  ProjectSummaryActionConfig,
  ScriptExecutionOutcome,
} from '../interfaces/project-summary.interface';
import { CodebaseAnalysisService } from './codebase-analysis.service';
import { ProjectSummaryAiService } from './project-summary-ai.service';
import { ProjectSummaryDataService } from './project-summary-data.service';
import { ScriptSandboxService } from './script-sandbox.service';

export interface ProjectSummaryRunOutcome {
  executionId: string;
  status: AutomationExecutionStatus;
  message: string;
  result?: GeneratedProjectSummaryResult;
}

@Injectable()
export class ProjectSummaryExecutionService implements OnModuleInit {
  private readonly logger = new Logger(ProjectSummaryExecutionService.name);

  constructor(
    @InjectRepository(AutomationEntity)
    private readonly automationRepo: Repository<AutomationEntity>,
    @InjectRepository(AutomationExecutionEntity)
    private readonly executionRepo: Repository<AutomationExecutionEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    private readonly dataService: ProjectSummaryDataService,
    private readonly sandboxService: ScriptSandboxService,
    private readonly aiService: ProjectSummaryAiService,
    @Optional()
    private readonly automationExecutionService?: AutomationExecutionService,
    @Optional()
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo?: Repository<WorkspaceEntity>,
    @Optional()
    private readonly codebaseService?: CodebaseAnalysisService,
  ) {}

  onModuleInit(): void {
    this.automationExecutionService?.registerCustomActionHandler(
      AutomationActionType.PROJECT_SUMMARY,
      async (automation, executionId, options) => {
        const outcome = await this.executeSummary(automation, executionId, options);
        return {
          executionId: outcome.executionId,
          status: outcome.status,
          recipientCount: 0,
          simulated: false,
          message: outcome.message,
        };
      },
    );
  }

  async executeSummary(
    summary: AutomationEntity,
    executionId: string,
    options: {
      triggerSource: AutomationExecutionTriggerSource;
      referenceInstant?: Date;
      attempt?: number;
      actorUserId?: string;
    },
  ): Promise<ProjectSummaryRunOutcome> {
    const referenceInstant = options.referenceInstant ?? new Date();
    const actingUserId = options.actorUserId || summary.userId;

    try {
      // 1. Re-verify workspace & board permissions at execution time
      const membership = await this.memberRepo.findOne({
        where: {
          workspaceId: summary.workspaceId,
          userId: actingUserId,
        },
      });
      if (!membership || membership.role === WorkspaceRole.VIEWER) {
        const msg =
          'User no longer has non-VIEWER permissions in the target workspace.';
        await this.markFailed(summary.id, executionId, msg, options.attempt);
        return {
          executionId,
          status: AutomationExecutionStatus.FAILED,
          message: msg,
        };
      }

      if (summary.boardId) {
        const board = await this.boardRepo.findOne({
          where: {
            id: summary.boardId,
            workspaceId: summary.workspaceId,
            isArchived: false,
          },
        });
        if (!board) {
          const msg = 'Configured board no longer exists or is archived.';
          await this.markFailed(summary.id, executionId, msg, options.attempt);
          return {
            executionId,
            status: AutomationExecutionStatus.FAILED,
            message: msg,
          };
        }
      }

      const config = summary.actionConfig as unknown as ProjectSummaryActionConfig;

      // 2. Collect internal workspace/board data
      const internalData = await this.dataService.collectInternalData({
        workspaceId: summary.workspaceId,
        boardId: summary.boardId,
        summaryType: config.summaryType,
        includeSections: config.includeSections,
        customStartDate: config.customStartDate,
        customEndDate: config.customEndDate,
        timeZone: summary.timezone || 'UTC',
        referenceInstant,
      });

      // 3. Execute optional Custom Script in isolated sandbox
      let scriptResult: ScriptExecutionOutcome | null = null;
      if (config.scriptConfig?.enabled) {
        const scriptInput: Record<string, any> = {
          workspace: internalData.workspace,
          board: internalData.board,
          period: internalData.period,
          selectedSections: internalData.includedSections,
          config: config.scriptConfig.inputConfig || {},
        };

        if (internalData.hasInternalData) {
          scriptInput.counts = internalData.counts;
          if (config.includeSections?.completedTasks) {
            scriptInput.completedTasks = internalData.completedTasks;
          }
          if (config.includeSections?.pendingTasks) {
            scriptInput.pendingTasks = internalData.pendingTasks;
          }
          if (config.includeSections?.overdueTasks) {
            scriptInput.overdueTasks = internalData.overdueTasks;
          }
          if (config.includeSections?.memberProductivity) {
            scriptInput.memberProductivity = internalData.memberProductivity;
          }
          if (
            config.includeSections?.teamActivity ||
            config.includeSections?.taskActivityHistory
          ) {
            scriptInput.teamActivity = internalData.teamActivity;
          }
          if (config.includeSections?.commentsAndDiscussions) {
            scriptInput.recentComments = internalData.recentComments;
          }
        }

        scriptResult = await this.sandboxService.executeScript({
          language: config.scriptConfig.language,
          code: config.scriptConfig.code,
          input: scriptInput,
          allowExternalApi:
            config.scriptConfig.allowExternalApi === true ? true : undefined,
          allowedDomains: config.scriptConfig.allowedDomains || [],
        });
      }

      // 4. Route AI Research: Local Codebase Analysis vs External Web Research
      const workspace = this.workspaceRepo
        ? await this.workspaceRepo.findOne({ where: { id: summary.workspaceId } })
        : null;

      const intent = this.codebaseService
        ? await this.codebaseService.resolveResearchIntent(
            config.aiConfig,
            Boolean(workspace?.repositoryConfig?.localPath),
          )
        : config.aiConfig?.enabled && config.aiConfig?.includeExternalResearch
          ? 'WEB'
          : 'NONE';

      let codebaseAnalysis: CodebaseAnalysisPayload | null = null;
      if (
        this.codebaseService &&
        (intent === 'CODEBASE' || intent === 'BOTH')
      ) {
        codebaseAnalysis = await this.codebaseService.analyzeCodebase({
          workspaceId: summary.workspaceId,
          workspaceName: internalData.workspace.name,
          repositoryConfig: workspace?.repositoryConfig ?? null,
          aiConfig: config.aiConfig,
          summaryType: config.summaryType,
          customStartDate: config.customStartDate,
          customEndDate: config.customEndDate,
          timeZone: summary.timezone || 'UTC',
          referenceInstant,
          intent,
        });
      }

      let externalResearch: ExternalResearchPayload | null = null;
      if (intent === 'WEB' || intent === 'BOTH') {
        externalResearch = await this.aiService.runOptionalExternalResearch({
          ...config.aiConfig,
          includeExternalResearch: true,
        });
      } else if (config.aiConfig?.enabled) {
        externalResearch = {
          enabled: false,
          executed: false,
          queries: [],
          summary: null,
          citations: [],
        };
      }

      // 5. Generate final combined summary
      const synthesis = await this.aiService.synthesizeSummary({
        userId: actingUserId,
        title: summary.name,
        description: summary.description,
        internalData,
        scriptResult,
        externalResearch: config.aiConfig?.enabled ? externalResearch : null,
        codebaseAnalysis: config.aiConfig?.enabled ? codebaseAnalysis : null,
        aiConfig: config.aiConfig,
      });

      const finishedAt = new Date();
      const result: GeneratedProjectSummaryResult = {
        summaryType: config.summaryType,
        generatedAt: finishedAt.toISOString(),
        triggerSource: options.triggerSource,
        finalSummaryMarkdown: synthesis.markdown,
        aiUsed: synthesis.aiUsed,
        aiProvider: synthesis.provider ?? null,
        aiModel: synthesis.model ?? null,
        tokenUsage: synthesis.tokenUsage ?? null,
        internalData,
        scriptResult,
        externalResearch: config.aiConfig?.enabled ? externalResearch : null,
        codebaseAnalysis: config.aiConfig?.enabled ? codebaseAnalysis : null,
      };

      await this.executionRepo.update(executionId, {
        status: AutomationExecutionStatus.SUCCESS,
        finishedAt,
        recipientCount: 0,
        resultSummary: result as any,
        errorMessage: null,
        attempt: options.attempt ?? 1,
      });

      await this.automationRepo.update(summary.id, {
        lastRunAt: finishedAt,
        lastStatus: AutomationExecutionStatus.SUCCESS,
        lastError: null,
      });

      return {
        executionId,
        status: AutomationExecutionStatus.SUCCESS,
        message: scriptResult && !scriptResult.ok
          ? `Summary generated with script warning: ${scriptResult.error}`
          : 'Project summary generated successfully.',
        result,
      };
    } catch (err: any) {
      const msg = this.sanitizeError(
        err?.message || 'Unexpected error during summary generation.',
      );
      await this.markFailed(summary.id, executionId, msg, options.attempt);
      this.logger.error(
        `Project summary ${summary.id} execution ${executionId} failed: ${msg}`,
      );
      return {
        executionId,
        status: AutomationExecutionStatus.FAILED,
        message: msg,
      };
    }
  }

  private async markFailed(
    summaryId: string,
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
    await this.automationRepo.update(summaryId, {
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
