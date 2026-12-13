import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import {
  AutomationActionType,
  AutomationFrequency,
  AutomationSourceMode,
  AutomationTriggerType,
} from '../interfaces/automation.interface';
import { AutomationValidationService } from './automation-validation.service';

describe('AutomationValidationService', () => {
  let service: AutomationValidationService;
  let automationRepo: any;
  let memberRepo: any;
  let boardRepo: any;

  beforeEach(() => {
    automationRepo = {
      count: jest.fn(async () => 0),
    };
    memberRepo = {
      findOne: jest.fn(async () => ({
        workspaceId: '11111111-1111-4111-8111-111111111111',
        userId: '22222222-2222-4222-8222-222222222222',
        role: WorkspaceRole.MEMBER,
        workspace: { name: 'Engineering' },
      })),
    };
    boardRepo = {
      findOne: jest.fn(async () => ({
        id: '33333333-3333-4333-8333-333333333333',
        title: 'Sprint Board',
      })),
    };

    service = new AutomationValidationService(
      automationRepo,
      memberRepo,
      boardRepo,
    );
  });

  it('safely analyzes a task/report script and extracts schedule & email hints', () => {
    const res = service.analyzeScript(
      `// Fetch completed and pending tasks and generate daily progress report\nconst tasks = getTasks({ status: ['completed', 'pending', 'overdue'] });\nsendReportEmail({ to: 'manager@gmail.com', cc: ['teamlead@gmail.com'] });`,
      'Execute this script every day at 9 AM and send the generated report to my email.',
    );

    expect(res.safe).toBe(true);
    expect(res.blockedReasons).toEqual([]);
    expect(res.recommendedActionType).toBe(
      AutomationActionType.SEND_PROJECT_REPORT,
    );
    expect(res.detectedFrequency).toBe(AutomationFrequency.DAILY);
    expect(res.detectedExecutionTime).toBe('09:00');
    expect(res.detectedEmails).toEqual([
      'manager@gmail.com',
      'teamlead@gmail.com',
    ]);
  });

  it('blocks scripts containing unsafe operations like eval, child_process, or process.env', () => {
    const res = service.analyzeScript(
      `const cp = require('child_process'); eval('process.env.JWT_SECRET');`,
      'Run shell command daily',
    );
    expect(res.safe).toBe(false);
    expect(res.blockedReasons.length).toBeGreaterThanOrEqual(2);
  });

  it('validates and deduplicates To/CC recipients and rejects invalid timezones or VIEWER role', async () => {
    const valid = await service.validateAndNormalizeDraft(
      '22222222-2222-4222-8222-222222222222',
      {
        name: 'Daily Progress Report',
        workspaceId: '11111111-1111-4111-8111-111111111111',
        sourceMode: AutomationSourceMode.NATURAL_LANGUAGE,
        actionType: AutomationActionType.SEND_PROJECT_REPORT,
        triggerType: AutomationTriggerType.SCHEDULED,
        frequency: AutomationFrequency.DAILY,
        executionTime: '09:00',
        timezone: 'Asia/Kolkata',
        recipients: ['Manager@gmail.com', 'manager@gmail.com'],
        ccEmails: ['manager@gmail.com', 'TeamLead@gmail.com'],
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
          emailSubject: 'Daily Project Progress Report',
        },
      },
      { checkQuotas: true },
    );

    expect(valid.draft.recipients).toEqual(['manager@gmail.com']);
    expect(valid.draft.ccEmails).toEqual(['teamlead@gmail.com']);

    await expect(
      service.validateAndNormalizeDraft(
        '22222222-2222-4222-8222-222222222222',
        { ...valid.draft, timezone: 'Mars/Olympus' },
      ),
    ).rejects.toThrow(BadRequestException);

    memberRepo.findOne.mockResolvedValueOnce({
      workspaceId: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      role: WorkspaceRole.VIEWER,
    });

    await expect(
      service.validateAndNormalizeDraft(
        '22222222-2222-4222-8222-222222222222',
        valid.draft,
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
