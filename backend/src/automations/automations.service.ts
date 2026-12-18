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
import { ActivityAction } from '../shared/enums/activity-action.enum';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { CreateAutomationDto, UpdateAutomationDto } from './dto/automation.dto';
import { AutomationExecutionEntity } from './entities/automation-execution.entity';
import { AutomationEntity } from './entities/automation.entity';
import {
  AutomationActionType,
  AutomationDraftPayload,
  AutomationExecutionStatus,
  AutomationExecutionTriggerSource,
  AutomationSourceMode,
  AutomationTriggerType,
} from './interfaces/automation.interface';
import { AutomationExecutionService, AutomationRunOutcome } from './services/automation-execution.service';
import { AutomationValidationService } from './services/automation-validation.service';
import { computeAutomationNextRunAt } from './utils/automation-schedule.util';

const AUTOMATION_RELATIONS = ['workspace', 'board', 'user', 'updater'];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AuthorizedAutomationContext {
  automation: AutomationEntity;
  member: WorkspaceMemberEntity;
  isWorkspaceOwner: boolean;
}

@Injectable()
export class AutomationsService {
  constructor(
    @InjectRepository(AutomationEntity)
    private readonly automationRepo: Repository<AutomationEntity>,
    @InjectRepository(AutomationExecutionEntity)
    private readonly executionRepo: Repository<AutomationExecutionEntity>,
    private readonly validationService: AutomationValidationService,
    private readonly executionService: AutomationExecutionService,
    @Optional()
    private readonly activityLogsService?: ActivityLogsService,
  ) {}

  async listUserAutomations(
    userId: string,
    workspaceId?: string,
  ): Promise<AutomationEntity[]> {
    const where: Record<string, any> = {
      userId,
      actionType: In([
        AutomationActionType.SEND_PROJECT_REPORT,
        AutomationActionType.SEND_TASK_DIGEST,
      ]),
    };
    if (workspaceId) {
      if (!UUID_REGEX.test(workspaceId)) {
        throw new BadRequestException('Invalid workspaceId format.');
      }
      await this.validationService.assertWorkspaceAutomationAccess(
        workspaceId,
        userId,
      );
      where.workspaceId = workspaceId;
    }

    return this.automationRepo.find({
      where,
      relations: AUTOMATION_RELATIONS,
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  /**
   * Workspace-owner-only retrieval of all automations belonging to a workspace,
   * including automations created by workspace members.
   */
  async listWorkspaceAutomationsForOwner(
    userId: string,
    workspaceId: string,
  ): Promise<AutomationEntity[]> {
    if (!UUID_REGEX.test(workspaceId)) {
      throw new BadRequestException('Invalid workspaceId format.');
    }

    const member = await this.validationService.getWorkspaceMembership(
      workspaceId,
      userId,
    );
    const isOwner = this.validationService.isWorkspaceOwner(
      member,
      member?.workspace,
      userId,
    );

    if (!member || !isOwner) {
      throw new ForbiddenException(
        'Only the workspace owner can access workspace member automations.',
      );
    }

    return this.automationRepo.find({
      where: { workspaceId },
      relations: AUTOMATION_RELATIONS,
      order: { createdAt: 'DESC' },
      take: 200,
    });
  }

  async getAutomationWithHistory(
    userId: string,
    automationId: string,
    workspaceId?: string,
  ): Promise<{
    automation: AutomationEntity;
    executions: AutomationExecutionEntity[];
  }> {
    const { automation } = await this.authorizeAutomationAccess(
      automationId,
      userId,
      'view',
      workspaceId,
    );
    const executions = await this.executionRepo.find({
      where: { automationId: automation.id },
      order: { createdAt: 'DESC' },
      take: 30,
    });
    return { automation, executions };
  }

  async getExecutionHistory(
    userId: string,
    automationId: string,
    workspaceId?: string,
  ): Promise<AutomationExecutionEntity[]> {
    await this.authorizeAutomationAccess(
      automationId,
      userId,
      'view',
      workspaceId,
    );
    return this.executionRepo.find({
      where: { automationId },
      order: { createdAt: 'DESC' },
      take: 30,
    });
  }

  async createFromDto(
    userId: string,
    dto: CreateAutomationDto,
  ): Promise<AutomationEntity> {
    return this.createFromDraft(
      userId,
      {
        name: dto.name,
        description: dto.description ?? null,
        sourceMode: dto.sourceMode ?? AutomationSourceMode.NATURAL_LANGUAGE,
        actionType: dto.actionType,
        triggerType: dto.triggerType ?? AutomationTriggerType.SCHEDULED,
        frequency: dto.frequency,
        executionTime: dto.executionTime,
        timezone: dto.timezone,
        dayOfWeek: dto.dayOfWeek ?? null,
        dayOfMonth: dto.dayOfMonth ?? null,
        customDaysOfWeek: dto.customDaysOfWeek ?? null,
        customIntervalDays: dto.customIntervalDays ?? null,
        startDate: dto.startDate ?? null,
        endDate: dto.endDate ?? null,
        workspaceId: dto.workspaceId,
        boardId: dto.boardId ?? null,
        recipients: dto.recipients,
        ccEmails: dto.ccEmails ?? [],
        isEnabled: dto.isEnabled ?? true,
        actionConfig: {
          reportPeriod: dto.actionConfig.reportPeriod,
          includeSections: dto.actionConfig.includeSections,
          attachPdf: Boolean(dto.actionConfig.attachPdf),
          emailSubject: dto.actionConfig.emailSubject,
          customBodyIntro: dto.actionConfig.customBodyIntro ?? null,
          customReportStartDate: dto.actionConfig.customReportStartDate ?? null,
          customReportEndDate: dto.actionConfig.customReportEndDate ?? null,
          analyzedScript: dto.actionConfig.analyzedScript
            ? {
                summary: dto.actionConfig.analyzedScript.summary,
                originalSnippetHash:
                  dto.actionConfig.analyzedScript.originalSnippetHash,
                originalScript:
                  dto.actionConfig.analyzedScript.originalScript ?? undefined,
                mappedOperations:
                  dto.actionConfig.analyzedScript.mappedOperations,
              }
            : null,
        },
      },
      dto.conversationId ?? null,
    );
  }

  async createFromDraft(
    userId: string,
    rawDraft: AutomationDraftPayload,
    conversationId: string | null = null,
  ): Promise<AutomationEntity> {
    const { draft } = await this.validationService.validateAndNormalizeDraft(
      userId,
      rawDraft,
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

    const entity = this.automationRepo.create({
      userId,
      createdBy: userId,
      updatedBy: userId,
      workspaceId: draft.workspaceId,
      boardId: draft.boardId ?? null,
      conversationId,
      name: draft.name,
      description: draft.description ?? null,
      sourceMode: draft.sourceMode,
      actionType: draft.actionType,
      actionConfig: draft.actionConfig,
      triggerType: draft.triggerType,
      frequency: draft.frequency,
      executionTime: draft.executionTime,
      timezone: draft.timezone,
      dayOfWeek: draft.dayOfWeek ?? null,
      dayOfMonth: draft.dayOfMonth ?? null,
      customDaysOfWeek: draft.customDaysOfWeek ?? null,
      customIntervalDays: draft.customIntervalDays ?? null,
      startDate: draft.startDate ?? null,
      endDate: draft.endDate ?? null,
      recipients: draft.recipients,
      ccEmails: draft.ccEmails,
      isEnabled: draft.isEnabled,
      nextRunAt,
    });

    const saved = await this.automationRepo.save(entity);
    const reloaded = await this.loadAutomationById(saved.id);

    await this.recordActivity({
      workspaceId: reloaded.workspaceId,
      boardId: reloaded.boardId ?? undefined,
      userId,
      action: ActivityAction.AUTOMATION_CREATED,
      metadata: {
        automationId: reloaded.id,
        automationName: reloaded.name,
        actionType: reloaded.actionType,
        creatorId: reloaded.userId,
        actorId: userId,
        isWorkspaceOwnerAction: false,
      },
    });

    return reloaded;
  }

  async updateAutomation(
    userId: string,
    automationId: string,
    dto: UpdateAutomationDto,
    requestedWorkspaceId?: string,
  ): Promise<AutomationEntity> {
    const { automation: existing, isWorkspaceOwner } =
      await this.authorizeAutomationAccess(
        automationId,
        userId,
        'manage',
        requestedWorkspaceId,
      );

    const targetWorkspaceId = dto.workspaceId ?? existing.workspaceId;
    if (targetWorkspaceId !== existing.workspaceId) {
      if (existing.userId !== userId) {
        throw new ForbiddenException(
          'Only the automation creator can move an automation to another workspace.',
        );
      }
      await this.validationService.assertWorkspaceQuota(targetWorkspaceId);
    }

    const existingAnalyzedScript = existing.actionConfig?.analyzedScript ?? null;
    const incomingAnalyzedScript = dto.actionConfig?.analyzedScript;
    const mergedAnalyzedScript =
      incomingAnalyzedScript !== undefined
        ? incomingAnalyzedScript
          ? {
              summary: incomingAnalyzedScript.summary,
              originalSnippetHash: incomingAnalyzedScript.originalSnippetHash,
              originalScript:
                incomingAnalyzedScript.originalScript ?? undefined,
              mappedOperations: incomingAnalyzedScript.mappedOperations,
            }
          : null
        : existingAnalyzedScript;

    const mergedDraft: AutomationDraftPayload = {
      name: dto.name ?? existing.name,
      description:
        dto.description !== undefined ? dto.description : existing.description,
      sourceMode: dto.sourceMode ?? existing.sourceMode,
      actionType: dto.actionType ?? existing.actionType,
      triggerType: dto.triggerType ?? existing.triggerType,
      frequency: dto.frequency ?? existing.frequency,
      executionTime: dto.executionTime ?? existing.executionTime,
      timezone: dto.timezone ?? existing.timezone,
      dayOfWeek:
        dto.dayOfWeek !== undefined ? dto.dayOfWeek : existing.dayOfWeek,
      dayOfMonth:
        dto.dayOfMonth !== undefined ? dto.dayOfMonth : existing.dayOfMonth,
      customDaysOfWeek:
        dto.customDaysOfWeek !== undefined
          ? dto.customDaysOfWeek
          : existing.customDaysOfWeek,
      customIntervalDays:
        dto.customIntervalDays !== undefined
          ? dto.customIntervalDays
          : existing.customIntervalDays,
      startDate:
        dto.startDate !== undefined ? dto.startDate : existing.startDate,
      endDate: dto.endDate !== undefined ? dto.endDate : existing.endDate,
      workspaceId: targetWorkspaceId,
      boardId: dto.boardId !== undefined ? dto.boardId : existing.boardId,
      recipients: dto.recipients ?? existing.recipients,
      ccEmails: dto.ccEmails ?? existing.ccEmails,
      isEnabled: dto.isEnabled ?? existing.isEnabled,
      actionConfig: dto.actionConfig
        ? {
            reportPeriod:
              dto.actionConfig.reportPeriod ??
              existing.actionConfig.reportPeriod,
            includeSections:
              dto.actionConfig.includeSections ??
              existing.actionConfig.includeSections,
            attachPdf:
              dto.actionConfig.attachPdf !== undefined
                ? Boolean(dto.actionConfig.attachPdf)
                : Boolean(existing.actionConfig.attachPdf),
            emailSubject:
              dto.actionConfig.emailSubject ??
              existing.actionConfig.emailSubject,
            customBodyIntro:
              dto.actionConfig.customBodyIntro !== undefined
                ? dto.actionConfig.customBodyIntro
                : existing.actionConfig.customBodyIntro ?? null,
            customReportStartDate:
              dto.actionConfig.customReportStartDate !== undefined
                ? dto.actionConfig.customReportStartDate
                : existing.actionConfig.customReportStartDate ?? null,
            customReportEndDate:
              dto.actionConfig.customReportEndDate !== undefined
                ? dto.actionConfig.customReportEndDate
                : existing.actionConfig.customReportEndDate ?? null,
            analyzedScript: mergedAnalyzedScript,
          }
        : existing.actionConfig,
    };

    const { draft } = await this.validationService.validateAndNormalizeDraft(
      userId,
      mergedDraft,
      { checkQuotas: false },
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

    // Clear preloaded relation objects so TypeORM persists updated FKs cleanly
    (existing as any).workspace = undefined;
    (existing as any).board = undefined;
    (existing as any).user = undefined;
    (existing as any).creator = undefined;
    (existing as any).updater = undefined;

    // Preserve original creator (userId / createdBy); record last updater (updatedBy)
    const originalCreatorId = existing.userId;
    const originalCreatedBy = existing.createdBy ?? existing.userId;

    Object.assign(existing, {
      userId: originalCreatorId,
      createdBy: originalCreatedBy,
      updatedBy: userId,
      workspaceId: draft.workspaceId,
      name: draft.name,
      description: draft.description,
      boardId: draft.boardId,
      sourceMode: draft.sourceMode,
      actionType: draft.actionType,
      actionConfig: draft.actionConfig,
      triggerType: draft.triggerType,
      frequency: draft.frequency,
      executionTime: draft.executionTime,
      timezone: draft.timezone,
      dayOfWeek: draft.dayOfWeek,
      dayOfMonth: draft.dayOfMonth,
      customDaysOfWeek: draft.customDaysOfWeek,
      customIntervalDays: draft.customIntervalDays,
      startDate: draft.startDate,
      endDate: draft.endDate,
      recipients: draft.recipients,
      ccEmails: draft.ccEmails,
      isEnabled: draft.isEnabled,
      nextRunAt,
    });

    await this.automationRepo.save(existing);
    const reloaded = await this.loadAutomationById(existing.id);

    await this.recordActivity({
      workspaceId: reloaded.workspaceId,
      boardId: reloaded.boardId ?? undefined,
      userId,
      action: ActivityAction.AUTOMATION_UPDATED,
      metadata: {
        automationId: reloaded.id,
        automationName: reloaded.name,
        actionType: reloaded.actionType,
        creatorId: reloaded.userId,
        actorId: userId,
        isWorkspaceOwnerAction: isWorkspaceOwner && reloaded.userId !== userId,
      },
    });

    return reloaded;
  }

  async toggleAutomation(
    userId: string,
    automationId: string,
    isEnabled: boolean,
    requestedWorkspaceId?: string,
  ): Promise<AutomationEntity> {
    const { automation: existing, isWorkspaceOwner } =
      await this.authorizeAutomationAccess(
        automationId,
        userId,
        'manage',
        requestedWorkspaceId,
      );

    (existing as any).workspace = undefined;
    (existing as any).board = undefined;
    (existing as any).user = undefined;
    (existing as any).creator = undefined;
    (existing as any).updater = undefined;

    existing.isEnabled = isEnabled;
    existing.updatedBy = userId;
    existing.nextRunAt = isEnabled
      ? computeAutomationNextRunAt({
          frequency: existing.frequency,
          executionTime: existing.executionTime,
          timezone: existing.timezone,
          dayOfWeek: existing.dayOfWeek,
          dayOfMonth: existing.dayOfMonth,
          customDaysOfWeek: existing.customDaysOfWeek,
          customIntervalDays: existing.customIntervalDays,
          startDate: existing.startDate,
          endDate: existing.endDate,
        })
      : null;

    await this.automationRepo.save(existing);
    const reloaded = await this.loadAutomationById(existing.id);

    await this.recordActivity({
      workspaceId: reloaded.workspaceId,
      boardId: reloaded.boardId ?? undefined,
      userId,
      action: isEnabled
        ? ActivityAction.AUTOMATION_RESUMED
        : ActivityAction.AUTOMATION_PAUSED,
      metadata: {
        automationId: reloaded.id,
        automationName: reloaded.name,
        actionType: reloaded.actionType,
        creatorId: reloaded.userId,
        actorId: userId,
        isWorkspaceOwnerAction: isWorkspaceOwner && reloaded.userId !== userId,
        isEnabled,
      },
    });

    return reloaded;
  }

  async deleteAutomation(
    userId: string,
    automationId: string,
    requestedWorkspaceId?: string,
  ): Promise<{ deleted: true; id: string }> {
    const { automation: existing, isWorkspaceOwner } =
      await this.authorizeAutomationAccess(
        automationId,
        userId,
        'manage',
        requestedWorkspaceId,
      );

    await this.recordActivity({
      workspaceId: existing.workspaceId,
      boardId: existing.boardId ?? undefined,
      userId,
      action: ActivityAction.AUTOMATION_DELETED,
      metadata: {
        automationId: existing.id,
        automationName: existing.name,
        actionType: existing.actionType,
        creatorId: existing.userId,
        actorId: userId,
        isWorkspaceOwnerAction: isWorkspaceOwner && existing.userId !== userId,
      },
    });

    await this.automationRepo.remove(existing);
    return { deleted: true, id: automationId };
  }

  async triggerManualRun(
    userId: string,
    automationId: string,
    requestedWorkspaceId?: string,
  ): Promise<AutomationRunOutcome> {
    const { automation } = await this.authorizeAutomationAccess(
      automationId,
      userId,
      'manage',
      requestedWorkspaceId,
    );

    const execution = await this.executionRepo.save(
      this.executionRepo.create({
        automationId: automation.id,
        triggerSource: AutomationExecutionTriggerSource.MANUAL,
        status: AutomationExecutionStatus.PROCESSING,
        scheduledFor: null,
        startedAt: new Date(),
        recipientCount:
          (automation.recipients?.length ?? 0) +
          (automation.ccEmails?.length ?? 0),
        attempt: 1,
      }),
    );

    const outcome = await this.executionService.executeAutomation(
      automation,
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

  async authorizeAutomationAccess(
    automationId: string,
    userId: string,
    mode: 'view' | 'manage' = 'view',
    requestedWorkspaceId?: string,
  ): Promise<AuthorizedAutomationContext> {
    if (requestedWorkspaceId && !UUID_REGEX.test(requestedWorkspaceId)) {
      throw new BadRequestException('Invalid workspaceId format.');
    }

    const automation = await this.loadAutomationById(automationId);

    if (requestedWorkspaceId && automation.workspaceId !== requestedWorkspaceId) {
      throw new ForbiddenException(
        'Automation does not belong to the requested workspace.',
      );
    }

    const member = await this.validationService.getWorkspaceMembership(
      automation.workspaceId,
      userId,
    );
    if (!member) {
      throw new ForbiddenException(
        'You do not have permission to access this automation.',
      );
    }

    const isWorkspaceOwner = this.validationService.isWorkspaceOwner(
      member,
      automation.workspace ?? member.workspace,
      userId,
    );

    if (!isWorkspaceOwner) {
      if (automation.userId !== userId) {
        throw new ForbiddenException(
          'You do not have permission to access this automation.',
        );
      }
      if (mode === 'manage' && member.role === WorkspaceRole.VIEWER) {
        throw new ForbiddenException(
          'VIEWER role is read-only and cannot create or modify automations.',
        );
      }
    }

    return { automation, member, isWorkspaceOwner };
  }

  async findOwnedAutomation(
    automationId: string,
    userId: string,
  ): Promise<AutomationEntity> {
    const { automation } = await this.authorizeAutomationAccess(
      automationId,
      userId,
      'view',
    );
    return automation;
  }

  private async loadAutomationById(
    automationId: string,
  ): Promise<AutomationEntity> {
    const automation = await this.automationRepo.findOne({
      where: { id: automationId },
      relations: AUTOMATION_RELATIONS,
    });
    if (!automation) {
      throw new NotFoundException(`Automation "${automationId}" not found.`);
    }
    return automation;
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
      // Activity log failures must not block primary automation operations
    }
  }
}
