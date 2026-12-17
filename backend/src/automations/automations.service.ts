import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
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

@Injectable()
export class AutomationsService {
  constructor(
    @InjectRepository(AutomationEntity)
    private readonly automationRepo: Repository<AutomationEntity>,
    @InjectRepository(AutomationExecutionEntity)
    private readonly executionRepo: Repository<AutomationExecutionEntity>,
    private readonly validationService: AutomationValidationService,
    private readonly executionService: AutomationExecutionService,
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
      await this.validationService.assertWorkspaceAutomationAccess(
        workspaceId,
        userId,
      );
      where.workspaceId = workspaceId;
    }

    return this.automationRepo.find({
      where,
      relations: ['workspace', 'board'],
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  async getAutomationWithHistory(
    userId: string,
    automationId: string,
  ): Promise<{
    automation: AutomationEntity;
    executions: AutomationExecutionEntity[];
  }> {
    const automation = await this.findOwnedAutomation(automationId, userId);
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
  ): Promise<AutomationExecutionEntity[]> {
    await this.findOwnedAutomation(automationId, userId);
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
    return this.findOwnedAutomation(saved.id, userId);
  }

  async updateAutomation(
    userId: string,
    automationId: string,
    dto: UpdateAutomationDto,
  ): Promise<AutomationEntity> {
    const existing = await this.findOwnedAutomation(automationId, userId);
    await this.validationService.assertWorkspaceAutomationAccess(
      existing.workspaceId,
      userId,
    );

    const targetWorkspaceId = dto.workspaceId ?? existing.workspaceId;
    if (targetWorkspaceId !== existing.workspaceId) {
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

    // Clear preloaded relation objects so TypeORM persists updated workspaceId/boardId (including null)
    (existing as any).workspace = undefined;
    (existing as any).board = undefined;

    Object.assign(existing, {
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
    return this.findOwnedAutomation(existing.id, userId);
  }

  async toggleAutomation(
    userId: string,
    automationId: string,
    isEnabled: boolean,
  ): Promise<AutomationEntity> {
    const existing = await this.findOwnedAutomation(automationId, userId);
    await this.validationService.assertWorkspaceAutomationAccess(
      existing.workspaceId,
      userId,
    );

    existing.isEnabled = isEnabled;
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
    return this.findOwnedAutomation(existing.id, userId);
  }

  async deleteAutomation(
    userId: string,
    automationId: string,
  ): Promise<{ deleted: true; id: string }> {
    const existing = await this.findOwnedAutomation(automationId, userId);
    await this.automationRepo.remove(existing);
    return { deleted: true, id: automationId };
  }

  async triggerManualRun(
    userId: string,
    automationId: string,
  ): Promise<AutomationRunOutcome> {
    const automation = await this.findOwnedAutomation(automationId, userId);
    await this.validationService.assertWorkspaceAutomationAccess(
      automation.workspaceId,
      userId,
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
      },
    );

    if (outcome.status === AutomationExecutionStatus.FAILED) {
      throw new BadGatewayException(outcome.message);
    }

    return outcome;
  }

  async findOwnedAutomation(
    automationId: string,
    userId: string,
  ): Promise<AutomationEntity> {
    const automation = await this.automationRepo.findOne({
      where: { id: automationId },
      relations: ['workspace', 'board'],
    });
    if (!automation) {
      throw new NotFoundException(`Automation "${automationId}" not found.`);
    }
    if (automation.userId !== userId) {
      throw new ForbiddenException(
        'You do not have permission to access this automation.',
      );
    }
    return automation;
  }
}
