import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { AutomationExecutionEntity } from '../automations/entities/automation-execution.entity';
import { AutomationEntity } from '../automations/entities/automation.entity';
import {
  AutomationActionType,
  AutomationExecutionStatus,
  AutomationExecutionTriggerSource,
  AutomationFrequency,
  AutomationSourceMode,
  AutomationTriggerType,
} from '../automations/interfaces/automation.interface';
import { computeAutomationNextRunAt } from '../automations/utils/automation-schedule.util';
import { BoardsService } from '../boards/boards.service';
import { BoardEntity } from '../boards/entities/board.entity';
import { ActivityAction } from '../shared/enums/activity-action.enum';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import {
  CreateProjectSummaryDto,
  TestCustomScriptDto,
  UpdateProjectSummaryDto,
} from './dto/project-summary.dto';
import {
  GeneratedProjectSummaryResult,
  ProjectSummaryActionConfig,
  ProjectSummaryCapabilities,
  ProjectSummaryCardDto,
  ProjectSummaryType,
  ScriptExecutionOutcome,
} from './interfaces/project-summary.interface';
import { CodebaseAnalysisService } from './services/codebase-analysis.service';
import { ProjectSummaryAiService } from './services/project-summary-ai.service';
import { ProjectSummaryDataService } from './services/project-summary-data.service';
import {
  ProjectSummaryExecutionService,
  ProjectSummaryRunOutcome,
} from './services/project-summary-execution.service';
import {
  MAX_EXECUTION_TIMEOUT_MS,
  MAX_MEMORY_MB,
  MAX_OUTPUT_BYTES,
  MAX_SCRIPT_LENGTH,
  ScriptSandboxService,
} from './services/script-sandbox.service';

@Injectable()
export class ProjectSummaryService {
  constructor(
    @InjectRepository(AutomationEntity)
    private readonly automationRepo: Repository<AutomationEntity>,
    @InjectRepository(AutomationExecutionEntity)
    private readonly executionRepo: Repository<AutomationExecutionEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    private readonly boardsService: BoardsService,
    private readonly dataService: ProjectSummaryDataService,
    private readonly sandboxService: ScriptSandboxService,
    private readonly aiService: ProjectSummaryAiService,
    private readonly executionService: ProjectSummaryExecutionService,
    @Optional()
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo?: Repository<WorkspaceEntity>,
    @Optional()
    private readonly codebaseService?: CodebaseAnalysisService,
    @Optional()
    private readonly activityLogsService?: ActivityLogsService,
  ) {}

  getCapabilities(): ProjectSummaryCapabilities {
    return {
      supportedLanguages: this.sandboxService.getSupportedLanguages(),
      maxScriptLength: MAX_SCRIPT_LENGTH,
      maxExecutionTimeoutMs: MAX_EXECUTION_TIMEOUT_MS,
      maxMemoryMb: MAX_MEMORY_MB,
      maxOutputBytes: MAX_OUTPUT_BYTES,
      webSearchConfigured: this.aiService.isWebSearchConfigured(),
      aiConfigured: this.aiService.isAiConfigured(),
      codebaseAnalysisConfigured: this.codebaseService?.isConfigured() ?? false,
    };
  }

  async listSummaries(
    userId: string,
    workspaceId?: string,
  ): Promise<ProjectSummaryCardDto[]> {
    const memberships = await this.memberRepo.find({
      where: { userId },
    });
    if (memberships.length === 0) {
      return [];
    }

    const roleByWorkspace = new Map<string, WorkspaceRole>();
    for (const m of memberships) {
      roleByWorkspace.set(m.workspaceId, m.role);
    }

    if (workspaceId && !roleByWorkspace.has(workspaceId)) {
      throw new ForbiddenException('You do not have access to this workspace.');
    }

    const targetWorkspaceIds = workspaceId
      ? [workspaceId]
      : Array.from(roleByWorkspace.keys());

    const rows = await this.automationRepo.find({
      where: {
        actionType: AutomationActionType.PROJECT_SUMMARY,
        workspaceId: In(targetWorkspaceIds),
      },
      relations: ['workspace', 'board', 'user', 'updater'],
      order: { createdAt: 'DESC' },
      take: 100,
    });

    if (rows.length === 0) return [];

    // Batch lookup of summaries with at least one successful result
    const summaryIds = rows.map((r) => r.id);
    const successRows = await this.executionRepo
      .createQueryBuilder('e')
      .select('DISTINCT e.automation_id', 'automationId')
      .where('e.automation_id IN (:...ids)', { ids: summaryIds })
      .andWhere('e.status = :status', { status: AutomationExecutionStatus.SUCCESS })
      .getRawMany<{ automationId: string }>();

    const hasResultSet = new Set(successRows.map((r) => r.automationId));

    const results: ProjectSummaryCardDto[] = [];
    for (const row of rows) {
      const role = roleByWorkspace.get(row.workspaceId);
      if (!role) continue;

      if (row.boardId) {
        try {
          await this.boardsService.assertBoardAccess(row.boardId, userId);
        } catch {
          continue;
        }
      }

      results.push(
        this.toCardDto(row, userId, role, hasResultSet.has(row.id)),
      );
    }

    return results;
  }

  async getSummaryDetail(
    userId: string,
    summaryId: string,
    executionId?: string,
  ): Promise<{
    summary: ProjectSummaryCardDto;
    latestResult: GeneratedProjectSummaryResult | null;
    executions: Array<{
      id: string;
      status: AutomationExecutionStatus;
      triggerSource: AutomationExecutionTriggerSource;
      startedAt: string;
      finishedAt: string | null;
      durationMs: number | null;
      attempt: number;
      errorMessage: string | null;
      resultSummary: GeneratedProjectSummaryResult | null;
    }>;
  }> {
    const { entity, role } = await this.findAuthorizedSummary(summaryId, userId);

    const executions = await this.executionRepo.find({
      where: { automationId: entity.id },
      order: { createdAt: 'DESC' },
      take: 25,
    });

    let targetExec: AutomationExecutionEntity | undefined;
    if (executionId) {
      targetExec = executions.find((e) => e.id === executionId);
      if (!targetExec) {
        targetExec =
          (await this.executionRepo.findOne({
            where: { id: executionId, automationId: entity.id },
          })) ?? undefined;
      }
    } else {
      targetExec =
        executions.find(
          (e) =>
            e.status === AutomationExecutionStatus.SUCCESS &&
            Boolean(e.resultSummary),
        ) ?? executions[0];
    }

    const hasAnySuccessResult = executions.some(
      (e) =>
        e.status === AutomationExecutionStatus.SUCCESS &&
        Boolean(e.resultSummary),
    );

    return {
      summary: this.toCardDto(entity, userId, role, hasAnySuccessResult),
      latestResult:
        (targetExec?.resultSummary as GeneratedProjectSummaryResult) || null,
      executions: executions.map((e) => ({
        id: e.id,
        status: e.status,
        triggerSource: e.triggerSource,
        startedAt: e.startedAt.toISOString(),
        finishedAt: e.finishedAt ? e.finishedAt.toISOString() : null,
        durationMs:
          e.finishedAt && e.startedAt
            ? Math.max(0, e.finishedAt.getTime() - e.startedAt.getTime())
            : null,
        attempt: e.attempt ?? 1,
        errorMessage: e.errorMessage,
        resultSummary:
          (e.resultSummary as GeneratedProjectSummaryResult) || null,
      })),
    };
  }

  async createSummary(
    userId: string,
    dto: CreateProjectSummaryDto,
  ): Promise<ProjectSummaryCardDto> {
    const member = await this.assertWritableWorkspaceAccess(
      dto.workspaceId,
      userId,
    );
    await this.assertValidBoardIfProvided(dto.boardId, dto.workspaceId, userId);

    const config = await this.normalizeAndValidateActionConfig({
      summaryType: dto.summaryType,
      includeSections: dto.includeSections,
      customStartDate: dto.customStartDate ?? null,
      customEndDate: dto.customEndDate ?? null,
      aiConfig: {
        enabled: Boolean(dto.aiConfig?.enabled),
        includeExternalResearch: Boolean(dto.aiConfig?.includeExternalResearch),
        researchScope: dto.aiConfig?.researchScope ?? 'AUTO',
        prompt: dto.aiConfig?.prompt?.trim() || null,
      },
      scriptConfig: {
        enabled: Boolean(dto.scriptConfig?.enabled),
        name: dto.scriptConfig?.name?.trim() || 'Custom Script',
        description: dto.scriptConfig?.description?.trim() || null,
        language: dto.scriptConfig?.language || 'javascript',
        code: dto.scriptConfig?.code || '',
        inputConfig: dto.scriptConfig?.inputConfig || {},
        allowExternalApi: Boolean(dto.scriptConfig?.allowExternalApi),
        allowedDomains: dto.scriptConfig?.allowedDomains || [],
        lastTestedAt: dto.scriptConfig?.lastTestedAt ?? null,
      },
    });

    const isEnabled = dto.isEnabled ?? true;
    const frequency = dto.frequency ?? AutomationFrequency.MANUAL;
    const executionTime = dto.executionTime ?? '09:00';
    const timezone = dto.timezone ?? 'UTC';
    this.validateScheduleFields({
      frequency,
      customDaysOfWeek: dto.customDaysOfWeek,
      customIntervalDays: dto.customIntervalDays,
      startDate: dto.startDate,
      endDate: dto.endDate,
    });

    const nextRunAt =
      isEnabled && frequency !== AutomationFrequency.MANUAL
        ? computeAutomationNextRunAt({
            frequency,
            executionTime,
            timezone,
            dayOfWeek: dto.dayOfWeek ?? 1,
            dayOfMonth: dto.dayOfMonth ?? 1,
            customDaysOfWeek: dto.customDaysOfWeek ?? null,
            customIntervalDays: dto.customIntervalDays ?? null,
            startDate: dto.startDate ?? null,
            endDate: dto.endDate ?? null,
          })
        : null;

    const entity = this.automationRepo.create({
      userId,
      createdBy: userId,
      updatedBy: userId,
      workspaceId: dto.workspaceId,
      boardId: dto.boardId ?? null,
      conversationId: null,
      name: dto.title.trim(),
      description: dto.description?.trim() || null,
      sourceMode: config.scriptConfig.enabled
        ? AutomationSourceMode.SCRIPT_ASSISTED
        : AutomationSourceMode.NATURAL_LANGUAGE,
      actionType: AutomationActionType.PROJECT_SUMMARY,
      actionConfig: config as any,
      triggerType: AutomationTriggerType.SCHEDULED,
      frequency,
      executionTime,
      timezone,
      dayOfWeek:
        frequency === AutomationFrequency.WEEKLY ? (dto.dayOfWeek ?? 1) : null,
      dayOfMonth:
        frequency === AutomationFrequency.MONTHLY ? (dto.dayOfMonth ?? 1) : null,
      customDaysOfWeek:
        frequency === AutomationFrequency.CUSTOM && dto.customDaysOfWeek?.length
          ? Array.from(new Set(dto.customDaysOfWeek)).sort((a, b) => a - b)
          : null,
      customIntervalDays:
        frequency === AutomationFrequency.CUSTOM && !dto.customDaysOfWeek?.length
          ? (dto.customIntervalDays ?? 1)
          : null,
      startDate: dto.startDate ?? null,
      endDate: dto.endDate ?? null,
      recipients: [],
      ccEmails: [],
      isEnabled,
      nextRunAt,
    });

    const saved = await this.automationRepo.save(entity);
    const loaded = await this.findAuthorizedSummary(saved.id, userId);

    await this.recordActivity({
      workspaceId: loaded.entity.workspaceId,
      boardId: loaded.entity.boardId ?? undefined,
      userId,
      action: ActivityAction.AUTOMATION_CREATED,
      metadata: {
        automationId: loaded.entity.id,
        automationName: loaded.entity.name,
        actionType: loaded.entity.actionType,
        creatorId: loaded.entity.userId,
        actorId: userId,
        isWorkspaceOwnerAction: false,
      },
    });

    return this.toCardDto(loaded.entity, userId, member.role, false);
  }

  async updateSummary(
    userId: string,
    summaryId: string,
    dto: UpdateProjectSummaryDto,
  ): Promise<ProjectSummaryCardDto> {
    const { entity, role } = await this.findAuthorizedSummary(summaryId, userId);
    this.assertCanModify(entity, userId, role);

    if (dto.workspaceId && dto.workspaceId !== entity.workspaceId) {
      throw new BadRequestException(
        'Cannot move an existing project summary to a different workspace.',
      );
    }

    const nextBoardId =
      dto.boardId !== undefined ? dto.boardId : entity.boardId;
    await this.assertValidBoardIfProvided(nextBoardId, entity.workspaceId, userId);

    const existingConfig =
      entity.actionConfig as unknown as ProjectSummaryActionConfig;

    const mergedConfig = await this.normalizeAndValidateActionConfig({
      summaryType: dto.summaryType ?? existingConfig.summaryType,
      includeSections: dto.includeSections ?? existingConfig.includeSections,
      customStartDate:
        dto.customStartDate !== undefined
          ? dto.customStartDate
          : existingConfig.customStartDate,
      customEndDate:
        dto.customEndDate !== undefined
          ? dto.customEndDate
          : existingConfig.customEndDate,
      aiConfig: dto.aiConfig
        ? {
            enabled: dto.aiConfig.enabled,
            includeExternalResearch: dto.aiConfig.includeExternalResearch,
            researchScope:
              dto.aiConfig.researchScope ??
              existingConfig.aiConfig?.researchScope ??
              'AUTO',
            prompt: dto.aiConfig.prompt?.trim() || null,
          }
        : existingConfig.aiConfig,
      scriptConfig: dto.scriptConfig
        ? {
            enabled: dto.scriptConfig.enabled,
            name: dto.scriptConfig.name?.trim() || 'Custom Script',
            description: dto.scriptConfig.description?.trim() || null,
            language: dto.scriptConfig.language,
            code: dto.scriptConfig.code || '',
            inputConfig: dto.scriptConfig.inputConfig || {},
            allowExternalApi: Boolean(dto.scriptConfig.allowExternalApi),
            allowedDomains: dto.scriptConfig.allowedDomains || [],
            lastTestedAt: dto.scriptConfig.lastTestedAt ?? null,
          }
        : existingConfig.scriptConfig,
    });

    const isEnabled = dto.isEnabled ?? entity.isEnabled;
    const frequency = dto.frequency ?? entity.frequency;
    const executionTime = dto.executionTime ?? entity.executionTime;
    const timezone = dto.timezone ?? entity.timezone;
    const startDate =
      dto.startDate !== undefined ? dto.startDate : entity.startDate;
    const endDate = dto.endDate !== undefined ? dto.endDate : entity.endDate;
    const customDaysOfWeek =
      dto.customDaysOfWeek !== undefined
        ? dto.customDaysOfWeek
        : entity.customDaysOfWeek;
    const customIntervalDays =
      dto.customIntervalDays !== undefined
        ? dto.customIntervalDays
        : entity.customIntervalDays;
    const dayOfWeek =
      dto.dayOfWeek !== undefined ? dto.dayOfWeek : entity.dayOfWeek;
    const dayOfMonth =
      dto.dayOfMonth !== undefined ? dto.dayOfMonth : entity.dayOfMonth;

    this.validateScheduleFields({
      frequency,
      customDaysOfWeek,
      customIntervalDays,
      startDate,
      endDate,
    });

    const nextRunAt =
      isEnabled && frequency !== AutomationFrequency.MANUAL
        ? computeAutomationNextRunAt({
            frequency,
            executionTime,
            timezone,
            dayOfWeek: dayOfWeek ?? 1,
            dayOfMonth: dayOfMonth ?? 1,
            customDaysOfWeek,
            customIntervalDays,
            startDate,
            endDate,
          })
        : null;

    // Clear preloaded relation objects so TypeORM persists updated FKs cleanly
    (entity as any).board = undefined;
    (entity as any).workspace = undefined;
    (entity as any).user = undefined;
    (entity as any).creator = undefined;
    (entity as any).updater = undefined;

    const originalCreatorId = entity.userId;
    const originalCreatedBy = entity.createdBy ?? entity.userId;

    Object.assign(entity, {
      userId: originalCreatorId,
      createdBy: originalCreatedBy,
      updatedBy: userId,
      name: dto.title ? dto.title.trim() : entity.name,
      description:
        dto.description !== undefined
          ? dto.description?.trim() || null
          : entity.description,
      boardId: nextBoardId ?? null,
      sourceMode: mergedConfig.scriptConfig.enabled
        ? AutomationSourceMode.SCRIPT_ASSISTED
        : AutomationSourceMode.NATURAL_LANGUAGE,
      actionConfig: mergedConfig as any,
      frequency,
      executionTime,
      timezone,
      dayOfWeek:
        frequency === AutomationFrequency.WEEKLY ? (dayOfWeek ?? 1) : null,
      dayOfMonth:
        frequency === AutomationFrequency.MONTHLY ? (dayOfMonth ?? 1) : null,
      customDaysOfWeek:
        frequency === AutomationFrequency.CUSTOM && customDaysOfWeek?.length
          ? Array.from(new Set(customDaysOfWeek)).sort((a, b) => a - b)
          : null,
      customIntervalDays:
        frequency === AutomationFrequency.CUSTOM && !customDaysOfWeek?.length
          ? (customIntervalDays ?? 1)
          : null,
      startDate,
      endDate,
      isEnabled,
      nextRunAt,
    });

    await this.automationRepo.save(entity);
    const detail = await this.getSummaryDetail(userId, entity.id);

    await this.recordActivity({
      workspaceId: entity.workspaceId,
      boardId: entity.boardId ?? undefined,
      userId,
      action: ActivityAction.AUTOMATION_UPDATED,
      metadata: {
        automationId: entity.id,
        automationName: entity.name,
        actionType: entity.actionType,
        creatorId: originalCreatorId,
        actorId: userId,
        isWorkspaceOwnerAction:
          role === WorkspaceRole.OWNER && originalCreatorId !== userId,
      },
    });

    return detail.summary;
  }

  async toggleSummary(
    userId: string,
    summaryId: string,
    isEnabled: boolean,
  ): Promise<ProjectSummaryCardDto> {
    const { entity, role } = await this.findAuthorizedSummary(summaryId, userId);
    this.assertCanModify(entity, userId, role);

    (entity as any).board = undefined;
    (entity as any).workspace = undefined;
    (entity as any).user = undefined;
    (entity as any).creator = undefined;
    (entity as any).updater = undefined;

    entity.isEnabled = isEnabled;
    entity.updatedBy = userId;
    entity.nextRunAt =
      isEnabled && entity.frequency !== AutomationFrequency.MANUAL
        ? computeAutomationNextRunAt({
            frequency: entity.frequency,
            executionTime: entity.executionTime,
            timezone: entity.timezone,
            dayOfWeek: entity.dayOfWeek,
            dayOfMonth: entity.dayOfMonth,
            customDaysOfWeek: entity.customDaysOfWeek,
            customIntervalDays: entity.customIntervalDays,
            startDate: entity.startDate,
            endDate: entity.endDate,
          })
        : null;

    await this.automationRepo.save(entity);
    const detail = await this.getSummaryDetail(userId, entity.id);

    await this.recordActivity({
      workspaceId: entity.workspaceId,
      boardId: entity.boardId ?? undefined,
      userId,
      action: isEnabled
        ? ActivityAction.AUTOMATION_RESUMED
        : ActivityAction.AUTOMATION_PAUSED,
      metadata: {
        automationId: entity.id,
        automationName: entity.name,
        actionType: entity.actionType,
        creatorId: entity.userId,
        actorId: userId,
        isWorkspaceOwnerAction:
          role === WorkspaceRole.OWNER && entity.userId !== userId,
        isEnabled,
      },
    });

    return detail.summary;
  }

  async deleteSummary(
    userId: string,
    summaryId: string,
  ): Promise<{ deleted: true; id: string }> {
    const { entity, role } = await this.findAuthorizedSummary(summaryId, userId);
    this.assertCanModify(entity, userId, role);

    await this.recordActivity({
      workspaceId: entity.workspaceId,
      boardId: entity.boardId ?? undefined,
      userId,
      action: ActivityAction.AUTOMATION_DELETED,
      metadata: {
        automationId: entity.id,
        automationName: entity.name,
        actionType: entity.actionType,
        creatorId: entity.userId,
        actorId: userId,
        isWorkspaceOwnerAction:
          role === WorkspaceRole.OWNER && entity.userId !== userId,
      },
    });

    await this.automationRepo.remove(entity);
    return { deleted: true, id: summaryId };
  }

  async runSummaryNow(
    userId: string,
    summaryId: string,
  ): Promise<ProjectSummaryRunOutcome> {
    const { entity, role } = await this.findAuthorizedSummary(summaryId, userId);
    if (role === WorkspaceRole.VIEWER) {
      throw new ForbiddenException(
        'VIEWER role is read-only and cannot trigger summary generation.',
      );
    }

    const execution = await this.executionRepo.save(
      this.executionRepo.create({
        automationId: entity.id,
        triggerSource: AutomationExecutionTriggerSource.MANUAL,
        status: AutomationExecutionStatus.PROCESSING,
        scheduledFor: null,
        startedAt: new Date(),
        recipientCount: 0,
        attempt: 1,
      }),
    );

    const outcome = await this.executionService.executeSummary(
      entity,
      execution.id,
      {
        triggerSource: AutomationExecutionTriggerSource.MANUAL,
        referenceInstant: new Date(),
        attempt: 1,
        actorUserId: userId,
      },
    );

    if (outcome.status === AutomationExecutionStatus.FAILED) {
      throw new BadGatewayException(outcome.message);
    }

    return outcome;
  }

  async testCustomScript(
    userId: string,
    dto: TestCustomScriptDto,
  ): Promise<ScriptExecutionOutcome> {
    await this.assertWritableWorkspaceAccess(dto.workspaceId, userId);
    await this.assertValidBoardIfProvided(dto.boardId, dto.workspaceId, userId);

    const internalData = await this.dataService.collectInternalData({
      workspaceId: dto.workspaceId,
      boardId: dto.boardId ?? null,
      summaryType: dto.summaryType ?? ProjectSummaryType.WORKSPACE_OVERVIEW,
      includeSections: {
        overview: true,
        completedTasks: true,
        pendingTasks: true,
        overdueTasks: true,
        memberProductivity: true,
        teamActivity: true,
        taskActivityHistory: true,
        commentsAndDiscussions: true,
      },
    });

    return this.sandboxService.executeScript({
      language: dto.language,
      code: dto.code,
      input: {
        workspace: internalData.workspace,
        board: internalData.board,
        period: internalData.period,
        counts: internalData.counts,
        completedTasks: internalData.completedTasks,
        pendingTasks: internalData.pendingTasks,
        overdueTasks: internalData.overdueTasks,
        memberProductivity: internalData.memberProductivity,
        teamActivity: internalData.teamActivity,
        config: dto.inputConfig || {},
      },
      allowExternalApi:
        typeof dto.allowExternalApi === 'boolean'
          ? dto.allowExternalApi
          : undefined,
      allowedDomains: dto.allowedDomains || [],
    });
  }

  async captureCodebaseSnapshot(userId: string, workspaceId: string) {
    await this.assertWritableWorkspaceAccess(workspaceId, userId);
    if (!this.workspaceRepo || !this.codebaseService) {
      throw new BadRequestException('Codebase snapshot service is unavailable.');
    }

    const workspace = await this.workspaceRepo.findOne({
      where: { id: workspaceId },
    });
    if (!workspace) {
      throw new NotFoundException(`Workspace "${workspaceId}" not found.`);
    }
    if (!workspace.repositoryConfig?.localPath) {
      throw new BadRequestException(
        'No local project directory is connected to this workspace. Configure it in Workspace Settings first.',
      );
    }

    try {
      return await this.codebaseService.captureManualSnapshot({
        workspaceId,
        repositoryConfig: workspace.repositoryConfig,
      });
    } catch (err: any) {
      throw new BadRequestException(
        err?.message || 'Unable to capture local codebase snapshot.',
      );
    }
  }

  private async findAuthorizedSummary(
    summaryId: string,
    userId: string,
  ): Promise<{ entity: AutomationEntity; role: WorkspaceRole }> {
    const entity = await this.automationRepo.findOne({
      where: {
        id: summaryId,
        actionType: AutomationActionType.PROJECT_SUMMARY,
      },
      relations: ['workspace', 'board', 'user', 'updater'],
    });
    if (!entity) {
      throw new NotFoundException(`Project summary "${summaryId}" not found.`);
    }

    const membership = await this.memberRepo.findOne({
      where: { workspaceId: entity.workspaceId, userId },
    });
    if (!membership) {
      throw new ForbiddenException(
        'You do not have permission to access this project summary.',
      );
    }

    if (entity.boardId) {
      await this.boardsService.assertBoardAccess(entity.boardId, userId);
    }

    const effectiveRole =
      entity.workspace?.ownerId === userId
        ? WorkspaceRole.OWNER
        : membership.role;

    return { entity, role: effectiveRole };
  }

  private async assertWritableWorkspaceAccess(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMemberEntity> {
    const member = await this.memberRepo.findOne({
      where: { workspaceId, userId },
    });
    if (!member) {
      throw new ForbiddenException('You do not have access to this workspace.');
    }
    if (member.role === WorkspaceRole.VIEWER) {
      throw new ForbiddenException(
        'VIEWER role is read-only and cannot create or run project summaries.',
      );
    }
    return member;
  }

  private assertCanModify(
    entity: AutomationEntity,
    userId: string,
    role: WorkspaceRole,
  ): void {
    if (role === WorkspaceRole.VIEWER) {
      throw new ForbiddenException(
        'VIEWER role is read-only and cannot modify project summaries.',
      );
    }
    const isOwnerOrAdmin =
      role === WorkspaceRole.OWNER || role === WorkspaceRole.ADMIN;
    if (entity.userId !== userId && !isOwnerOrAdmin) {
      throw new ForbiddenException(
        'Only the creator or a workspace Admin/Owner can modify this project summary.',
      );
    }
  }

  private async assertValidBoardIfProvided(
    boardId: string | null | undefined,
    workspaceId: string,
    userId: string,
  ): Promise<void> {
    if (!boardId) return;
    const board = await this.boardRepo.findOne({
      where: { id: boardId, workspaceId, isArchived: false },
    });
    if (!board) {
      throw new NotFoundException(
        `Board "${boardId}" was not found in the selected workspace.`,
      );
    }
    await this.boardsService.assertBoardAccess(boardId, userId);
  }

  private async normalizeAndValidateActionConfig(
    config: ProjectSummaryActionConfig,
  ): Promise<ProjectSummaryActionConfig> {
    if (config.summaryType === ProjectSummaryType.CUSTOM_DATE_RANGE) {
      if (!config.customStartDate || !config.customEndDate) {
        throw new BadRequestException(
          'customStartDate and customEndDate are required for Custom Date Range summaries.',
        );
      }
      if (config.customStartDate > config.customEndDate) {
        throw new BadRequestException(
          'customStartDate cannot be after customEndDate.',
        );
      }
    }

    if (config.scriptConfig.enabled) {
      if (!this.sandboxService.isLanguageSupported(config.scriptConfig.language)) {
        throw new BadRequestException(
          `Script language "${config.scriptConfig.language}" is not supported in this execution environment.`,
        );
      }
      if (!config.scriptConfig.code?.trim()) {
        throw new BadRequestException(
          'Custom script code is required when Custom Script is enabled.',
        );
      }
      const astCheck = await this.sandboxService.analyzeScript(
        config.scriptConfig.language,
        config.scriptConfig.code,
      );
      if (!astCheck.metadata.validSyntax) {
        throw new BadRequestException(
          astCheck.metadata.syntaxError || 'Custom script contains syntax errors.',
        );
      }
      if (!astCheck.metadata.safe) {
        throw new BadRequestException(
          `Custom script blocked by security check: ${astCheck.metadata.blockedReasons.join(' ')}`,
        );
      }
    }

    return config;
  }

  private validateScheduleFields(params: {
    frequency: AutomationFrequency;
    customDaysOfWeek?: number[] | null;
    customIntervalDays?: number | null;
    startDate?: string | null;
    endDate?: string | null;
  }): void {
    if (params.startDate && params.endDate && params.startDate > params.endDate) {
      throw new BadRequestException('startDate must be on or before endDate.');
    }
    if (params.frequency === AutomationFrequency.CUSTOM) {
      const hasDays =
        Array.isArray(params.customDaysOfWeek) &&
        params.customDaysOfWeek.length > 0;
      const hasInterval =
        params.customIntervalDays !== null &&
        params.customIntervalDays !== undefined;
      if (!hasDays && !hasInterval) {
        throw new BadRequestException(
          'For CUSTOM frequency, provide customDaysOfWeek or customIntervalDays.',
        );
      }
    }
  }

  private toCardDto(
    entity: AutomationEntity,
    userId: string,
    role: WorkspaceRole,
    hasLatestResult: boolean,
  ): ProjectSummaryCardDto {
    const config = entity.actionConfig as unknown as ProjectSummaryActionConfig;
    const isWorkspaceOwner =
      role === WorkspaceRole.OWNER || entity.workspace?.ownerId === userId;
    const isOwnerOrAdmin = isWorkspaceOwner || role === WorkspaceRole.ADMIN;
    return {
      id: entity.id,
      userId: entity.userId,
      workspaceId: entity.workspaceId,
      boardId: entity.boardId,
      title: entity.name,
      description: entity.description,
      summaryType: config?.summaryType || ProjectSummaryType.WORKSPACE_OVERVIEW,
      isEnabled: entity.isEnabled,
      frequency: entity.frequency,
      executionTime: entity.executionTime,
      timezone: entity.timezone,
      dayOfWeek: entity.dayOfWeek,
      dayOfMonth: entity.dayOfMonth,
      customDaysOfWeek: entity.customDaysOfWeek,
      customIntervalDays: entity.customIntervalDays,
      startDate: entity.startDate,
      endDate: entity.endDate,
      nextRunAt: entity.nextRunAt ? entity.nextRunAt.toISOString() : null,
      lastRunAt: entity.lastRunAt ? entity.lastRunAt.toISOString() : null,
      lastStatus: entity.lastStatus,
      lastError: entity.lastError,
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
      createdBy: entity.createdBy ?? entity.userId,
      updatedBy: entity.updatedBy ?? null,
      user: entity.user
        ? {
            id: entity.user.id,
            name: entity.user.name,
            email: entity.user.email,
            avatarUrl: entity.user.avatarUrl ?? null,
          }
        : null,
      updater: entity.updater
        ? {
            id: entity.updater.id,
            name: entity.updater.name,
            email: entity.updater.email,
            avatarUrl: entity.updater.avatarUrl ?? null,
          }
        : null,
      workspace: entity.workspace
        ? {
            id: entity.workspace.id,
            name: entity.workspace.name,
            slug: entity.workspace.slug,
            ownerId: entity.workspace.ownerId,
          }
        : undefined,
      board: entity.board
        ? {
            id: entity.board.id,
            title: entity.board.title,
          }
        : null,
      config,
      canEdit:
        role !== WorkspaceRole.VIEWER && (entity.userId === userId || isOwnerOrAdmin),
      canRun: role !== WorkspaceRole.VIEWER || isWorkspaceOwner,
      hasLatestResult,
    };
  }

  private async recordActivity(data: {
    workspaceId: string;
    boardId?: string;
    userId: string;
    action: ActivityAction;
    metadata: Record<string, any>;
  }): Promise<void> {
    if (!this.activityLogsService) return;
    try {
      await this.activityLogsService.create({
        workspaceId: data.workspaceId,
        boardId: data.boardId,
        userId: data.userId,
        action: data.action,
        metadata: data.metadata,
      });
    } catch {
      // Activity log failures must not block primary summary operations
    }
  }
}
