import { ReportsPdfService } from './reports-pdf.service';
import { ReportPeriodType } from '../shared/enums/report-period-type.enum';
import { ReportDataPayload } from './interfaces/report-data.interface';
import { buildReportEmailHtml } from '../mail/templates/report-email.template';

describe('ReportsPdfService & Synchronized Email Template', () => {
  const buildSampleReport = (
    memberTaskCounts: ReportDataPayload['taskStatistics']['memberTaskCounts'],
    totals = { totalTasks: 10, completedTasks: 6, pendingTasks: 2, inProgressTasks: 2, completionPercentage: 60 },
  ): ReportDataPayload => ({
    workspace: {
      id: 'ws-1',
      name: 'Acme Engineering',
      slug: 'acme-engineering',
      description: 'Core engineering workspace',
    },
    period: {
      type: ReportPeriodType.WEEKLY,
      key: '2026-W48',
      label: 'Nov 23 – Nov 29, 2026',
      startDate: '2026-11-23T00:00:00.000Z',
      endDate: '2026-11-30T00:00:00.000Z',
      timeZone: 'UTC',
    },
    generatedAt: '2026-11-25T10:00:00.000Z',
    taskStatistics: {
      totalTasks: totals.totalTasks,
      completedTasks: totals.completedTasks,
      pendingTasks: totals.pendingTasks,
      inProgressTasks: totals.inProgressTasks,
      overdueTasks: 0,
      newlyCreatedTasks: 0,
      memberTaskCounts,
    },
    productivityAnalytics: {
      completionPercentage: totals.completionPercentage,
      createdInPeriod: 0,
      completedInPeriod: 0,
      completedOnTimeTasks: 0,
      completedLateTasks: 0,
      createdVsCompletedRatio: null,
      carriedForwardTasksCount: 0,
      averageCompletionTimeHours: null,
      completedSampleSize: 0,
      timeSeries: [],
      statusBreakdown: [],
    },
    activitySummary: {
      totalActivitiesCount: 0,
      tasksCreatedCount: 0,
      tasksMovedCount: 0,
      assignmentsCount: 0,
      commentsCount: 0,
      completedTransitionsCount: 0,
      reopenedTasksCount: 0,
      recentActivities: [],
    },
    observations: [],
  });

  it('generates a valid PDF buffer with Task Statistics and Member-Wise Productivity including zero-task members', async () => {
    const pdfService = new ReportsPdfService();
    const sampleReport = buildSampleReport([
      {
        userId: 'u-1',
        name: 'Alice Johnson',
        email: 'alice@kanban.dev',
        avatarUrl: null,
        role: 'OWNER',
        assignedCount: 5,
        completedCount: 4,
        inProgressCount: 1,
        pendingCount: 0,
        overdueCount: 0,
        completionRate: 80,
        activityCount: 0,
        commentsCount: 0,
      },
      {
        userId: 'u-2',
        name: 'Bob Smith',
        email: 'bob@kanban.dev',
        avatarUrl: null,
        role: 'MEMBER',
        assignedCount: 0,
        completedCount: 0,
        inProgressCount: 0,
        pendingCount: 0,
        overdueCount: 0,
        completionRate: 0,
        activityCount: 0,
        commentsCount: 0,
      },
    ]);

    const buffer = await pdfService.generatePdfBuffer(sampleReport);
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('generates a valid PDF buffer when workspace has zero tasks and no members', async () => {
    const pdfService = new ReportsPdfService();
    const emptyReport = buildSampleReport([], {
      totalTasks: 0,
      completedTasks: 0,
      pendingTasks: 0,
      inProgressTasks: 0,
      completionPercentage: 0,
    });

    const buffer = await pdfService.generatePdfBuffer(emptyReport);
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('renders email HTML with both Task Statistics and Member-Wise Productivity', () => {
    const report = buildSampleReport(
      [
        {
          userId: 'u-1',
          name: 'Alice Johnson',
          email: 'alice@kanban.dev',
          avatarUrl: null,
          role: 'OWNER',
          assignedCount: 4,
          completedCount: 2,
          inProgressCount: 1,
          pendingCount: 1,
          overdueCount: 0,
          completionRate: 50,
          activityCount: 0,
          commentsCount: 0,
        },
        {
          userId: 'u-2',
          name: 'Zero Tasks Member',
          email: 'zero@kanban.dev',
          avatarUrl: null,
          role: 'MEMBER',
          assignedCount: 0,
          completedCount: 0,
          inProgressCount: 0,
          pendingCount: 0,
          overdueCount: 0,
          completionRate: 0,
          activityCount: 0,
          commentsCount: 0,
        },
      ],
      { totalTasks: 4, completedTasks: 2, pendingTasks: 1, inProgressTasks: 1, completionPercentage: 50 },
    );

    const html = buildReportEmailHtml(report, 'Alice Johnson', 'Weekly team check-in');

    expect(html).toContain('Task Statistics');
    expect(html).toContain('Member-Wise Productivity');
    expect(html).toContain('Brief Productivity Summary');
    expect(html).toContain('Alice Johnson');
    expect(html).toContain('Zero Tasks Member');
    expect(html).toContain('50%');
    expect(html).toContain('0%');
    expect(html).not.toContain('Important Observations');
  });
});
