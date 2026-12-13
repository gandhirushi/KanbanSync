import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import {
  ReportsSchedulerService,
  REPORTS_QUEUE_NAME,
  JOB_SHARE_REPORT_EMAIL,
} from './reports-scheduler.service';
import { ReportsService } from './reports.service';
import { ReportsPdfService } from './reports-pdf.service';
import { MailService } from '../mail/mail.service';
import { ReportPeriodType } from '../shared/enums/report-period-type.enum';

jest.mock('bullmq', () => {
  const mockQueueInstance = {
    on: jest.fn(),
    removeJobScheduler: jest.fn().mockResolvedValue(true),
    add: jest.fn().mockResolvedValue({ id: 'job-1' }),
    close: jest.fn().mockResolvedValue(undefined),
  };
  const mockWorkerInstance = {
    on: jest.fn(),
    close: jest.fn().mockResolvedValue(undefined),
  };
  return {
    Queue: jest.fn().mockImplementation(() => mockQueueInstance),
    Worker: jest.fn().mockImplementation(() => mockWorkerInstance),
    __mockQueueInstance: mockQueueInstance,
    __mockWorkerInstance: mockWorkerInstance,
  };
});

describe('ReportsSchedulerService', () => {
  let schedulerService: ReportsSchedulerService;
  let reportsService: any;
  let reportsPdfService: any;
  let mailService: any;

  beforeEach(async () => {
    jest.clearAllMocks();

    reportsService = {
      getReport: jest.fn().mockResolvedValue({
        workspace: { id: 'ws-1', name: 'Acme', slug: 'acme', description: null },
        period: {
          type: ReportPeriodType.WEEKLY,
          key: '2026-W48',
          label: 'Nov 23 – Nov 29, 2026',
          startDate: '2026-11-23T00:00:00.000Z',
          endDate: '2026-11-30T00:00:00.000Z',
          timeZone: 'UTC',
        },
        generatedAt: '2026-11-25T10:00:00.000Z',
        taskStatistics: { memberTaskCounts: [] },
        productivityAnalytics: {},
        activitySummary: { recentActivities: [] },
        observations: [],
      }),
    };

    reportsPdfService = {
      generatePdfBuffer: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4 mock')),
    };

    mailService = {
      sendIndividually: jest.fn().mockResolvedValue({
        sentCount: 2,
        failedRecipients: [],
        simulated: true,
      }),
    };

    const configValues: Record<string, any> = {
      nodeEnv: 'development',
      'redis.host': 'localhost',
      'redis.port': 6379,
      'smtp.host': '',
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsSchedulerService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, def?: any) =>
              configValues[key] !== undefined ? configValues[key] : def,
            ),
          },
        },
        { provide: ReportsService, useValue: reportsService },
        { provide: ReportsPdfService, useValue: reportsPdfService },
        { provide: MailService, useValue: mailService },
      ],
    }).compile();

    schedulerService = module.get<ReportsSchedulerService>(ReportsSchedulerService);
  });

  it('initializes BullMQ email queue/worker and cleans up legacy snapshot schedulers on bootstrap', async () => {
    const bullmqMock = jest.requireMock('bullmq');
    await schedulerService.onApplicationBootstrap();

    expect(Queue).toHaveBeenCalledWith(
      REPORTS_QUEUE_NAME,
      expect.any(Object),
    );
    expect(Worker).toHaveBeenCalledWith(
      REPORTS_QUEUE_NAME,
      expect.any(Function),
      expect.any(Object),
    );
    expect(bullmqMock.__mockQueueInstance.removeJobScheduler).toHaveBeenCalledTimes(3);

    await schedulerService.onModuleDestroy();
    expect(bullmqMock.__mockWorkerInstance.close).toHaveBeenCalledTimes(1);
    expect(bullmqMock.__mockQueueInstance.close).toHaveBeenCalledTimes(1);
  });

  it('enqueues email delivery asynchronously and processes PDF attachment sharing', async () => {
    const bullmqMock = jest.requireMock('bullmq');
    await schedulerService.onApplicationBootstrap();

    const enqueueRes = await schedulerService.enqueueShareReportEmail({
      workspaceId: 'ws-1',
      senderName: 'Alice Johnson',
      period: ReportPeriodType.WEEKLY,
      referenceDate: '2026-11-25',
      recipients: ['bob@company.com', 'carol@company.com'],
      subject: 'Weekly Sprint Report',
      customMessage: 'Great progress this week!',
    });

    expect(enqueueRes.queued).toBe(true);
    expect(enqueueRes.recipientCount).toBe(2);
    expect(bullmqMock.__mockQueueInstance.add).toHaveBeenCalledWith(
      JOB_SHARE_REPORT_EMAIL,
      expect.objectContaining({ workspaceId: 'ws-1' }),
      expect.any(Object),
    );

    const processRes = await schedulerService.processShareReportEmail({
      workspaceId: 'ws-1',
      senderName: 'Alice Johnson',
      period: ReportPeriodType.WEEKLY,
      referenceDate: '2026-11-25',
      recipients: ['bob@company.com', 'carol@company.com'],
      subject: 'Weekly Sprint Report',
      customMessage: 'Great progress this week!',
    });

    expect(reportsPdfService.generatePdfBuffer).toHaveBeenCalledTimes(1);
    expect(mailService.sendIndividually).toHaveBeenCalledWith(
      expect.objectContaining({
        recipients: ['bob@company.com', 'carol@company.com'],
        subject: 'Weekly Sprint Report',
        attachments: [
          expect.objectContaining({
            contentType: 'application/pdf',
          }),
        ],
      }),
    );
    expect(processRes).toEqual({ sentCount: 2, failedCount: 0, simulated: true });
  });
});
