import {
  BadRequestException,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { ReportPeriodType } from '../shared/enums/report-period-type.enum';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { AutomationsService } from './automations.service';
import { CreateAutomationDto, UpdateAutomationDto } from './dto/automation.dto';
import {
  AutomationActionType,
  AutomationFrequency,
  AutomationSourceMode,
  AutomationTriggerType,
} from './interfaces/automation.interface';
import { AutomationValidationService } from './services/automation-validation.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '99999999-9999-4999-8999-999999999999';
const WORKSPACE_A = '22222222-2222-4222-8222-222222222222';
const WORKSPACE_B = '33333333-3333-4333-8333-333333333333';
const BOARD_A = '44444444-4444-4444-8444-444444444444';
const AUTOMATION_ID = '55555555-5555-4555-8555-555555555555';

describe('Automations DTO Validation & AutomationsService', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
    transformOptions: {
      enableImplicitConversion: true,
    },
  });

  describe('CreateAutomationDto & UpdateAutomationDto ValidationPipe', () => {
    it('accepts full edit payload including sourceMode, triggerType, workspaceId, and actionConfig.analyzedScript', async () => {
      const payload = {
        name: 'Daily Engineering Digest',
        description: 'Automated morning progress report',
        sourceMode: AutomationSourceMode.SCRIPT_ASSISTED,
        actionType: AutomationActionType.SEND_PROJECT_REPORT,
        triggerType: AutomationTriggerType.SCHEDULED,
        frequency: AutomationFrequency.DAILY,
        executionTime: '09:30',
        timezone: 'Asia/Kolkata',
        dayOfWeek: null,
        dayOfMonth: null,
        customDaysOfWeek: null,
        customIntervalDays: null,
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        workspaceId: WORKSPACE_A,
        boardId: BOARD_A,
        recipients: ['Manager@Company.com'],
        ccEmails: ['Lead@Company.com'],
        isEnabled: true,
        actionConfig: {
          reportPeriod: ReportPeriodType.DAILY,
          includeSections: {
            completedTasks: true,
            pendingTasks: true,
            overdueTasks: true,
            memberProductivity: false,
          },
          attachPdf: true,
          emailSubject: 'Daily Engineering Digest — KanbanSync',
          customBodyIntro: 'Here is today’s update.',
          customReportStartDate: null,
          customReportEndDate: null,
          analyzedScript: {
            summary: 'Mapped script to daily report email',
            originalSnippetHash: 'abc123def456',
            originalScript: 'const tasks = getTasks(); sendReportEmail();',
            mappedOperations: [
              'fetch_workspace_completed_tasks',
              'format_and_send_email',
            ],
          },
        },
      };

      const validated = await pipe.transform(payload, {
        type: 'body',
        metatype: UpdateAutomationDto,
      });

      expect(validated.sourceMode).toBe(AutomationSourceMode.SCRIPT_ASSISTED);
      expect(validated.triggerType).toBe(AutomationTriggerType.SCHEDULED);
      expect(validated.workspaceId).toBe(WORKSPACE_A);
      expect(validated.recipients).toEqual(['manager@company.com']);
      expect(validated.ccEmails).toEqual(['lead@company.com']);
      expect(validated.actionConfig?.analyzedScript?.originalSnippetHash).toBe(
        'abc123def456',
      );
    });

    it('accepts actionConfig.analyzedScript: null on both CreateAutomationDto and UpdateAutomationDto', async () => {
      const base = {
        name: 'Weekly Summary',
        sourceMode: AutomationSourceMode.NATURAL_LANGUAGE,
        actionType: AutomationActionType.SEND_TASK_DIGEST,
        triggerType: AutomationTriggerType.SCHEDULED,
        frequency: AutomationFrequency.WEEKLY,
        executionTime: '10:00',
        timezone: 'UTC',
        dayOfWeek: 1,
        workspaceId: WORKSPACE_A,
        boardId: null,
        recipients: ['user@example.com'],
        ccEmails: [],
        isEnabled: true,
        actionConfig: {
          reportPeriod: ReportPeriodType.WEEKLY,
          includeSections: {
            completedTasks: true,
            pendingTasks: true,
            overdueTasks: false,
            memberProductivity: true,
          },
          attachPdf: false,
          emailSubject: 'Weekly Summary',
          analyzedScript: null,
        },
      };

      const created = await pipe.transform(base, {
        type: 'body',
        metatype: CreateAutomationDto,
      });
      const updated = await pipe.transform(base, {
        type: 'body',
        metatype: UpdateAutomationDto,
      });

      expect(created.actionConfig.analyzedScript).toBeNull();
      expect(updated.actionConfig?.analyzedScript).toBeNull();
    });

    it('rejects non-whitelisted properties while keeping whitelist security active', async () => {
      await expect(
        pipe.transform(
          {
            name: 'Valid Name',
            unexpectedField: 'hack',
          },
          { type: 'body', metatype: UpdateAutomationDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            actionConfig: {
              emailSubject: 'Subject',
              maliciousNestedProp: true,
            },
          },
          { type: 'body', metatype: UpdateAutomationDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            workspaceId: 'not-a-uuid',
          },
          { type: 'body', metatype: UpdateAutomationDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('AutomationsService edit & permission flows', () => {
    let automationStore: Map<string, any>;
    let automationRepo: any;
    let executionRepo: any;
    let memberRepo: any;
    let boardRepo: any;
    let validationService: AutomationValidationService;
    let service: AutomationsService;

    beforeEach(() => {
      automationStore = new Map();

      automationRepo = {
        create: jest.fn((data: any) => ({ ...data })),
        save: jest.fn(async (entity: any) => {
          const id = entity.id || AUTOMATION_ID;
          const saved = {
            ...entity,
            id,
            createdAt: entity.createdAt || new Date(),
            updatedAt: new Date(),
          };
          automationStore.set(id, saved);
          return saved;
        }),
        findOne: jest.fn(async ({ where }: any) => {
          const found = automationStore.get(where.id);
          if (!found) return null;
          return {
            ...found,
            workspace: {
              id: found.workspaceId,
              name:
                found.workspaceId === WORKSPACE_B ? 'Product' : 'Engineering',
              slug: found.workspaceId === WORKSPACE_B ? 'product' : 'engineering',
            },
            board: found.boardId
              ? { id: found.boardId, title: 'Sprint Board' }
              : null,
          };
        }),
        find: jest.fn(async () => Array.from(automationStore.values())),
        count: jest.fn(async () => automationStore.size),
        remove: jest.fn(async (entity: any) => {
          automationStore.delete(entity.id);
          return entity;
        }),
      };

      executionRepo = {
        find: jest.fn(async () => []),
      };

      memberRepo = {
        findOne: jest.fn(async ({ where }: any) => {
          if (where.userId !== USER_ID) return null;
          if (where.workspaceId === WORKSPACE_A || where.workspaceId === WORKSPACE_B) {
            return {
              workspaceId: where.workspaceId,
              userId: USER_ID,
              role: WorkspaceRole.MEMBER,
              workspace: {
                id: where.workspaceId,
                name:
                  where.workspaceId === WORKSPACE_B ? 'Product' : 'Engineering',
              },
            };
          }
          return null;
        }),
      };

      boardRepo = {
        findOne: jest.fn(async ({ where }: any) => {
          if (where.id === BOARD_A && where.workspaceId === WORKSPACE_A) {
            return {
              id: BOARD_A,
              workspaceId: WORKSPACE_A,
              title: 'Sprint Board',
              isArchived: false,
            };
          }
          return null;
        }),
      };

      validationService = new AutomationValidationService(
        automationRepo,
        memberRepo,
        boardRepo,
      );

      service = new AutomationsService(
        automationRepo,
        executionRepo,
        validationService,
        {} as any,
      );
    });

    it('creates an automation with analyzedScript and updates it without losing config', async () => {
      const createDto = await pipe.transform(
        {
          name: 'Scripted Daily Report',
          description: 'Initial description',
          workspaceId: WORKSPACE_A,
          boardId: BOARD_A,
          sourceMode: AutomationSourceMode.SCRIPT_ASSISTED,
          actionType: AutomationActionType.SEND_PROJECT_REPORT,
          triggerType: AutomationTriggerType.SCHEDULED,
          frequency: AutomationFrequency.DAILY,
          executionTime: '09:00',
          timezone: 'Asia/Kolkata',
          recipients: ['manager@example.com'],
          ccEmails: ['lead@example.com'],
          isEnabled: true,
          actionConfig: {
            reportPeriod: ReportPeriodType.DAILY,
            includeSections: {
              completedTasks: true,
              pendingTasks: true,
              overdueTasks: true,
              memberProductivity: true,
            },
            attachPdf: true,
            emailSubject: 'Daily Progress Report',
            customBodyIntro: 'Automated morning intro',
            analyzedScript: {
              summary: 'Fetch tasks and email manager',
              originalSnippetHash: 'hash-1',
              originalScript: '// fetch completed tasks and send report',
              mappedOperations: [
                'fetch_workspace_completed_tasks',
                'format_and_send_email',
              ],
            },
          },
        },
        { type: 'body', metatype: CreateAutomationDto },
      );

      const created = await service.createFromDto(USER_ID, createDto);
      expect(created.sourceMode).toBe(AutomationSourceMode.SCRIPT_ASSISTED);
      expect(created.actionConfig.analyzedScript?.summary).toBe(
        'Fetch tasks and email manager',
      );

      // Re-save without changing config (simulating clicking Edit -> Save Changes)
      const unchangedUpdateDto = await pipe.transform(
        {
          name: created.name,
          description: created.description,
          sourceMode: created.sourceMode,
          actionType: created.actionType,
          triggerType: created.triggerType,
          frequency: created.frequency,
          executionTime: created.executionTime,
          timezone: created.timezone,
          dayOfWeek: created.dayOfWeek,
          dayOfMonth: created.dayOfMonth,
          customDaysOfWeek: created.customDaysOfWeek,
          customIntervalDays: created.customIntervalDays,
          startDate: created.startDate,
          endDate: created.endDate,
          workspaceId: created.workspaceId,
          boardId: created.boardId,
          recipients: created.recipients,
          ccEmails: created.ccEmails,
          isEnabled: created.isEnabled,
          actionConfig: created.actionConfig,
        },
        { type: 'body', metatype: UpdateAutomationDto },
      );

      const resaved = await service.updateAutomation(
        USER_ID,
        created.id,
        unchangedUpdateDto,
      );
      expect(resaved.name).toBe('Scripted Daily Report');
      expect(resaved.sourceMode).toBe(AutomationSourceMode.SCRIPT_ASSISTED);
      expect(resaved.actionConfig.customBodyIntro).toBe(
        'Automated morning intro',
      );
      expect(resaved.actionConfig.analyzedScript?.originalScript).toBe(
        '// fetch completed tasks and send report',
      );

      // Edit name, description, trigger schedule, workspaceId, boardId (cleared), and script
      const editedDto = await pipe.transform(
        {
          name: 'Weekly Product Digest',
          description: 'Updated description',
          sourceMode: AutomationSourceMode.SCRIPT_ASSISTED,
          actionType: AutomationActionType.SEND_TASK_DIGEST,
          triggerType: AutomationTriggerType.SCHEDULED,
          frequency: AutomationFrequency.WEEKLY,
          dayOfWeek: 3,
          executionTime: '14:30',
          timezone: 'UTC',
          workspaceId: WORKSPACE_B,
          boardId: null,
          recipients: ['pm@example.com'],
          ccEmails: [],
          isEnabled: true,
          actionConfig: {
            reportPeriod: ReportPeriodType.WEEKLY,
            includeSections: {
              completedTasks: true,
              pendingTasks: false,
              overdueTasks: true,
              memberProductivity: false,
            },
            attachPdf: false,
            emailSubject: 'Weekly Product Digest',
            customBodyIntro: 'Updated intro',
            analyzedScript: {
              summary: 'Updated weekly script summary',
              originalSnippetHash: 'hash-1',
              originalScript: '// weekly pending and overdue summary',
              mappedOperations: ['fetch_workspace_overdue_tasks'],
            },
          },
        },
        { type: 'body', metatype: UpdateAutomationDto },
      );

      const updated = await service.updateAutomation(
        USER_ID,
        created.id,
        editedDto,
      );
      expect(updated.name).toBe('Weekly Product Digest');
      expect(updated.description).toBe('Updated description');
      expect(updated.workspaceId).toBe(WORKSPACE_B);
      expect(updated.boardId).toBeNull();
      expect(updated.frequency).toBe(AutomationFrequency.WEEKLY);
      expect(updated.dayOfWeek).toBe(3);
      expect(updated.executionTime).toBe('14:30');
      expect(updated.timezone).toBe('UTC');
      expect(updated.actionConfig.reportPeriod).toBe(ReportPeriodType.WEEKLY);
      expect(updated.actionConfig.analyzedScript?.summary).toBe(
        'Updated weekly script summary',
      );
    });

    it('preserves existing actionConfig fields on partial PATCH updates', async () => {
      const created = await service.createFromDraft(USER_ID, {
        name: 'Morning Report',
        description: 'Desc',
        sourceMode: AutomationSourceMode.SCRIPT_ASSISTED,
        actionType: AutomationActionType.SEND_PROJECT_REPORT,
        triggerType: AutomationTriggerType.SCHEDULED,
        frequency: AutomationFrequency.DAILY,
        executionTime: '08:00',
        timezone: 'UTC',
        workspaceId: WORKSPACE_A,
        boardId: BOARD_A,
        recipients: ['a@example.com'],
        ccEmails: [],
        isEnabled: true,
        actionConfig: {
          reportPeriod: ReportPeriodType.WEEKLY,
          includeSections: {
            completedTasks: true,
            pendingTasks: false,
            overdueTasks: true,
            memberProductivity: false,
          },
          attachPdf: true,
          emailSubject: 'Original Subject',
          customBodyIntro: 'Keep this intro',
          analyzedScript: {
            summary: 'Keep this script',
            originalSnippetHash: 'hash-keep',
            originalScript: '// safe script',
            mappedOperations: ['format_and_send_email'],
          },
        },
      });

      const partialDto = await pipe.transform(
        {
          actionConfig: {
            emailSubject: 'New Subject Only',
          },
        },
        { type: 'body', metatype: UpdateAutomationDto },
      );

      const updated = await service.updateAutomation(
        USER_ID,
        created.id,
        partialDto,
      );

      expect(updated.actionConfig.emailSubject).toBe('New Subject Only');
      expect(updated.actionConfig.reportPeriod).toBe(ReportPeriodType.WEEKLY);
      expect(updated.actionConfig.includeSections).toEqual({
        completedTasks: true,
        pendingTasks: false,
        overdueTasks: true,
        memberProductivity: false,
      });
      expect(updated.actionConfig.attachPdf).toBe(true);
      expect(updated.actionConfig.customBodyIntro).toBe('Keep this intro');
      expect(updated.actionConfig.analyzedScript?.summary).toBe(
        'Keep this script',
      );
    });

    it('blocks unauthorized users and VIEWER workspace roles from editing', async () => {
      const created = await service.createFromDraft(USER_ID, {
        name: 'Private Report',
        sourceMode: AutomationSourceMode.NATURAL_LANGUAGE,
        actionType: AutomationActionType.SEND_PROJECT_REPORT,
        triggerType: AutomationTriggerType.SCHEDULED,
        frequency: AutomationFrequency.DAILY,
        executionTime: '09:00',
        timezone: 'UTC',
        workspaceId: WORKSPACE_A,
        recipients: ['owner@example.com'],
        ccEmails: [],
        isEnabled: true,
        actionConfig: {
          reportPeriod: ReportPeriodType.DAILY,
          includeSections: {
            completedTasks: true,
            pendingTasks: true,
            overdueTasks: true,
            memberProductivity: true,
          },
          attachPdf: false,
          emailSubject: 'Private Report',
        },
      });

      await expect(
        service.updateAutomation(OTHER_USER_ID, created.id, { name: 'Hacked' }),
      ).rejects.toThrow(ForbiddenException);

      memberRepo.findOne.mockResolvedValueOnce({
        workspaceId: WORKSPACE_A,
        userId: USER_ID,
        role: WorkspaceRole.VIEWER,
      });

      await expect(
        service.updateAutomation(USER_ID, created.id, { name: 'Blocked Edit' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects unsafe analyzedScript code during edit', async () => {
      const created = await service.createFromDraft(USER_ID, {
        name: 'Scripted Report',
        sourceMode: AutomationSourceMode.SCRIPT_ASSISTED,
        actionType: AutomationActionType.SEND_PROJECT_REPORT,
        triggerType: AutomationTriggerType.SCHEDULED,
        frequency: AutomationFrequency.DAILY,
        executionTime: '09:00',
        timezone: 'UTC',
        workspaceId: WORKSPACE_A,
        recipients: ['owner@example.com'],
        ccEmails: [],
        isEnabled: true,
        actionConfig: {
          reportPeriod: ReportPeriodType.DAILY,
          includeSections: {
            completedTasks: true,
            pendingTasks: true,
            overdueTasks: true,
            memberProductivity: true,
          },
          attachPdf: false,
          emailSubject: 'Scripted Report',
          analyzedScript: {
            summary: 'Safe script',
            originalSnippetHash: 'h1',
            originalScript: '// safe',
            mappedOperations: ['format_and_send_email'],
          },
        },
      });

      await expect(
        service.updateAutomation(USER_ID, created.id, {
          actionConfig: {
            analyzedScript: {
              summary: 'Unsafe edit',
              originalSnippetHash: 'h2',
              originalScript: 'eval("process.env.SECRET")',
              mappedOperations: ['format_and_send_email'],
            },
          },
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
