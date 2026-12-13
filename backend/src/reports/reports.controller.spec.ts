import { Test, TestingModule } from '@nestjs/testing';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ReportsPdfService } from './reports-pdf.service';
import { ReportsSchedulerService } from './reports-scheduler.service';
import { WorkspaceRolesGuard } from '../workspaces/guards/workspace-roles.guard';
import { ReportPeriodType } from '../shared/enums/report-period-type.enum';

describe('ReportsController', () => {
  let controller: ReportsController;
  let reportsService: any;
  let reportsPdfService: any;
  let schedulerService: any;

  beforeEach(async () => {
    reportsService = {
      getReport: jest.fn().mockResolvedValue({
        workspace: { id: 'ws-1', name: 'Acme', slug: 'acme' },
        period: { type: ReportPeriodType.WEEKLY, key: '2026-W48' },
      }),
      createSnapshot: jest.fn().mockResolvedValue({
        id: 'snap-1',
        workspaceId: 'ws-1',
        boardId: null,
        name: 'Sprint Snapshot',
        data: { taskStatistics: { totalTasks: 5 } },
        createdAt: new Date('2026-11-27T09:00:00.000Z'),
      }),
      listSnapshots: jest.fn().mockResolvedValue([
        {
          id: 'snap-1',
          workspaceId: 'ws-1',
          boardId: null,
          name: 'Sprint Snapshot',
          createdAt: new Date('2026-11-27T09:00:00.000Z'),
        },
      ]),
      getSnapshotById: jest.fn().mockResolvedValue({
        id: 'snap-1',
        workspaceId: 'ws-1',
        boardId: null,
        name: 'Sprint Snapshot',
        data: { taskStatistics: { totalTasks: 5 } },
        createdAt: new Date('2026-11-27T09:00:00.000Z'),
      }),
    };

    reportsPdfService = {
      generatePdfBuffer: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4 test')),
    };

    schedulerService = {
      enqueueShareReportEmail: jest.fn().mockResolvedValue({
        queued: true,
        recipientCount: 2,
        smtpConfigured: false,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [
        { provide: ReportsService, useValue: reportsService },
        { provide: ReportsPdfService, useValue: reportsPdfService },
        { provide: ReportsSchedulerService, useValue: schedulerService },
      ],
    })
      .overrideGuard(WorkspaceRolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<ReportsController>(ReportsController);
  });

  it('streams PDF buffer with proper headers on exportPdf', async () => {
    const res: any = {
      setHeader: jest.fn(),
      send: jest.fn(),
    };

    await controller.exportPdf(
      'ws-1',
      { period: ReportPeriodType.WEEKLY, referenceDate: '2026-11-25' },
      res,
    );

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      expect.stringContaining('kanban-report-acme-weekly-2026-W48.pdf'),
    );
    expect(res.send).toHaveBeenCalledWith(expect.any(Buffer));
  });

  it('queues asynchronous report email sharing and returns 202 payload', async () => {
    const result = await controller.shareReport(
      'ws-1',
      { id: 'u-1', name: 'Alice' },
      {
        period: ReportPeriodType.WEEKLY,
        referenceDate: '2026-11-25',
        recipients: ['bob@company.com', 'carol@company.com'],
        subject: 'Sprint Summary',
        customMessage: 'FYI',
      },
    );

    expect(result.queued).toBe(true);
    expect(result.recipientCount).toBe(2);
    expect(schedulerService.enqueueShareReportEmail).toHaveBeenCalledTimes(1);
  });

  it('creates, lists, and retrieves report snapshots', async () => {
    const created = await controller.createSnapshot('ws-1', {
      period: ReportPeriodType.WEEKLY,
      name: 'Sprint Snapshot',
    });
    expect(created.id).toBe('snap-1');
    expect(reportsService.createSnapshot).toHaveBeenCalledWith('ws-1', {
      period: ReportPeriodType.WEEKLY,
      name: 'Sprint Snapshot',
    });

    const list = await controller.listSnapshots('ws-1', {});
    expect(list).toHaveLength(1);
    expect(reportsService.listSnapshots).toHaveBeenCalledWith('ws-1', undefined);

    const detail = await controller.getSnapshot('ws-1', 'snap-1');
    expect(detail.data).toEqual({ taskStatistics: { totalTasks: 5 } });
    expect(reportsService.getSnapshotById).toHaveBeenCalledWith('ws-1', 'snap-1');
  });
});
