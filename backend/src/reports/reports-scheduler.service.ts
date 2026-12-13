import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker, Job, ConnectionOptions } from 'bullmq';
import { ReportPeriodType } from '../shared/enums/report-period-type.enum';
import { ReportsService } from './reports.service';
import { ReportsPdfService } from './reports-pdf.service';
import { MailService } from '../mail/mail.service';
import { buildReportEmailHtml } from '../mail/templates/report-email.template';

export const REPORTS_QUEUE_NAME = 'kanban-reports';
export const JOB_SHARE_REPORT_EMAIL = 'share-report-email';

const LEGACY_SNAPSHOT_SCHEDULER_IDS = [
  'reports-daily-generation',
  'reports-weekly-generation',
  'reports-monthly-generation',
];

export interface ShareReportEmailJobPayload {
  workspaceId: string;
  boardId?: string;
  senderName: string;
  period: ReportPeriodType;
  referenceDate?: string;
  startDate?: string;
  endDate?: string;
  recipients: string[];
  subject: string;
  customMessage?: string;
}

export type ReportsJobPayload = ShareReportEmailJobPayload;

export interface ReportsJobResult {
  sentCount?: number;
  failedCount?: number;
  simulated?: boolean;
}

@Injectable()
export class ReportsSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ReportsSchedulerService.name);
  private queue: Queue<ReportsJobPayload, ReportsJobResult> | null = null;
  private worker: Worker<ReportsJobPayload, ReportsJobResult> | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly reportsService: ReportsService,
    private readonly reportsPdfService: ReportsPdfService,
    private readonly mailService: MailService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const nodeEnv = this.configService.get<string>('nodeEnv', 'development');
    if (nodeEnv === 'test') {
      this.logger.log('Reports BullMQ queue is disabled in test environment.');
      return;
    }

    const connection = this.buildRedisConnectionOptions();

    try {
      this.queue = new Queue<ReportsJobPayload, ReportsJobResult>(
        REPORTS_QUEUE_NAME,
        {
          connection,
          defaultJobOptions: {
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 10000,
            },
            removeOnComplete: { count: 100 },
            removeOnFail: { count: 100 },
          },
        },
      );

      this.queue.on('error', (err) => {
        this.logger.error(`Reports BullMQ Queue error: ${err.message}`);
      });

      this.worker = new Worker<ReportsJobPayload, ReportsJobResult>(
        REPORTS_QUEUE_NAME,
        async (job) => this.handleJob(job),
        {
          connection,
          concurrency: 2,
        },
      );

      this.worker.on('completed', (job, result) => {
        this.logger.debug(
          `Completed report job ${job.name} (${job.id}): ${JSON.stringify(result)}`,
        );
      });

      this.worker.on('failed', (job, err) => {
        this.logger.error(
          `Failed report job ${job?.name ?? 'unknown'} (${job?.id ?? 'unknown'}, attempt ${job?.attemptsMade ?? 0}): ${err.message}`,
        );
      });

      this.worker.on('error', (err) => {
        this.logger.error(`Reports BullMQ Worker error: ${err.message}`);
      });

      // Clean up any legacy snapshot cron schedulers registered in Redis
      await Promise.allSettled(
        LEGACY_SNAPSHOT_SCHEDULER_IDS.map((id) =>
          this.queue!.removeJobScheduler(id),
        ),
      );

      this.logger.log(
        `Reports BullMQ email worker active (queue="${REPORTS_QUEUE_NAME}")`,
      );
    } catch (err: any) {
      this.logger.error(
        `Failed to initialize reports BullMQ worker: ${err?.message || err}`,
      );
    }
  }

  async handleJob(
    job: Pick<Job<ReportsJobPayload, ReportsJobResult>, 'id' | 'name' | 'data'>,
  ): Promise<ReportsJobResult> {
    if (job.name === JOB_SHARE_REPORT_EMAIL) {
      return this.processShareReportEmail(job.data);
    }
    this.logger.warn(`Ignoring unknown or deprecated report job: ${job.name}`);
    return {};
  }

  async processShareReportEmail(
    payload: ShareReportEmailJobPayload,
  ): Promise<ReportsJobResult> {
    const report = await this.reportsService.getReport(payload.workspaceId, {
      period: payload.period,
      boardId: payload.boardId,
      referenceDate: payload.referenceDate,
      startDate: payload.startDate,
      endDate: payload.endDate,
    });

    const html = buildReportEmailHtml(
      report,
      payload.senderName,
      payload.customMessage,
    );

    const pdfBuffer = await this.reportsPdfService.generatePdfBuffer(report);
    const safeSlug = report.workspace.slug.replace(/[^a-z0-9-_]/gi, '-');
    const filename = `kanban-report-${safeSlug}-${report.period.type.toLowerCase()}-${report.period.key}.pdf`;

    const result = await this.mailService.sendIndividually({
      recipients: payload.recipients,
      subject: payload.subject,
      html,
      attachments: [
        {
          filename,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    return {
      sentCount: result.sentCount,
      failedCount: result.failedRecipients.length,
      simulated: result.simulated,
    };
  }

  /**
   * Enqueues non-blocking email delivery onto BullMQ (falls back to async local dispatch if queue disabled).
   */
  async enqueueShareReportEmail(
    payload: ShareReportEmailJobPayload,
  ): Promise<{ queued: boolean; recipientCount: number; smtpConfigured: boolean }> {
    const smtpConfigured = Boolean(
      this.configService.get<string>('smtp.host', '').trim(),
    );

    if (this.queue) {
      await this.queue.add(JOB_SHARE_REPORT_EMAIL, payload, {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
      });
      return {
        queued: true,
        recipientCount: payload.recipients.length,
        smtpConfigured,
      };
    }

    // Non-blocking background execution when queue is disabled (e.g. test/local without BullMQ)
    void this.processShareReportEmail(payload).catch((err) => {
      this.logger.error(`Async report email dispatch failed: ${err?.message || err}`);
    });

    return {
      queued: true,
      recipientCount: payload.recipients.length,
      smtpConfigured,
    };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
    if (this.queue) {
      await this.queue.close();
      this.queue = null;
    }
  }

  private buildRedisConnectionOptions(): ConnectionOptions {
    const host = this.configService.get<string>('redis.host', 'localhost');
    const port = this.configService.get<number>('redis.port', 6379);
    const password = this.configService.get<string>('redis.password');

    return {
      host,
      port,
      password: password || undefined,
      maxRetriesPerRequest: null,
    };
  }
}
