import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker, Job, ConnectionOptions } from 'bullmq';
import {
  DueDateNotificationsService,
  DueDateRunSummary,
} from './due-date-notifications.service';

export const DUE_DATE_QUEUE_NAME = 'task-due-date-notifications';
export const DUE_DATE_SCHEDULER_ID = 'task-due-date-daily-check';
export const DUE_DATE_JOB_NAME = 'check-tasks-due-today';

export interface DueDateJobPayload {
  trigger: 'scheduled' | 'manual';
  referenceDateIso?: string;
}

@Injectable()
export class DueDateSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(DueDateSchedulerService.name);
  private queue: Queue<DueDateJobPayload, DueDateRunSummary> | null = null;
  private worker: Worker<DueDateJobPayload, DueDateRunSummary> | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly dueDateNotificationsService: DueDateNotificationsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const enabled = this.configService.get<boolean>(
      'dueDateScheduler.enabled',
      true,
    );
    if (!enabled) {
      this.logger.log('Due-date BullMQ scheduler is disabled via configuration.');
      return;
    }

    const connection = this.buildRedisConnectionOptions();
    const cronPattern = this.configService.get<string>(
      'dueDateScheduler.cron',
      '*/15 * * * *',
    );
    const timezone = this.dueDateNotificationsService.getConfiguredTimeZone();

    try {
      this.queue = new Queue<DueDateJobPayload, DueDateRunSummary>(
        DUE_DATE_QUEUE_NAME,
        {
          connection,
          defaultJobOptions: {
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 5000,
            },
            removeOnComplete: { count: 100 },
            removeOnFail: { count: 100 },
          },
        },
      );

      this.queue.on('error', (err) => {
        this.logger.error(`BullMQ Queue error: ${err.message}`);
      });

      this.worker = new Worker<DueDateJobPayload, DueDateRunSummary>(
        DUE_DATE_QUEUE_NAME,
        async (job) => this.handleJob(job),
        {
          connection,
          concurrency: 1,
        },
      );

      this.worker.on('completed', (job, result) => {
        this.logger.debug(
          `Completed due-date job ${job.id}: checked=${result?.tasksChecked ?? 0}, sent=${result?.notificationsCreated ?? 0}`,
        );
      });

      this.worker.on('failed', (job, err) => {
        this.logger.error(
          `Failed due-date job ${job?.id ?? 'unknown'} (attempt ${job?.attemptsMade ?? 0}): ${err.message}`,
        );
      });

      this.worker.on('error', (err) => {
        this.logger.error(`BullMQ Worker error: ${err.message}`);
      });

      // Upsert idempotent BullMQ job scheduler so restarts never duplicate schedules,
      // and run immediately on startup to catch any due dates that arrived during downtime.
      await this.queue.upsertJobScheduler(
        DUE_DATE_SCHEDULER_ID,
        {
          pattern: cronPattern,
          tz: timezone,
          immediately: true,
        },
        {
          name: DUE_DATE_JOB_NAME,
          data: { trigger: 'scheduled' },
          opts: {
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 5000,
            },
            removeOnComplete: { count: 100 },
            removeOnFail: { count: 100 },
          },
        },
      );

      this.logger.log(
        `⏰ BullMQ due-date scheduler active (queue="${DUE_DATE_QUEUE_NAME}", cron="${cronPattern}", tz="${timezone}")`,
      );
    } catch (err: any) {
      this.logger.error(
        `Failed to initialize due-date BullMQ scheduler: ${err?.message || err}`,
      );
    }
  }

  async handleJob(
    job: Pick<Job<DueDateJobPayload, DueDateRunSummary>, 'id' | 'name' | 'data'>,
  ): Promise<DueDateRunSummary> {
    const referenceDate = job.data?.referenceDateIso
      ? new Date(job.data.referenceDateIso)
      : new Date();
    return this.dueDateNotificationsService.processDueDateNotifications(
      referenceDate,
    );
  }

  /**
   * Enqueues an immediate one-off due-date check job onto the BullMQ queue.
   */
  async enqueueManualCheck(referenceDate?: Date): Promise<void> {
    if (!this.queue) {
      await this.dueDateNotificationsService.processDueDateNotifications(
        referenceDate,
      );
      return;
    }

    await this.queue.add(
      DUE_DATE_JOB_NAME,
      {
        trigger: 'manual',
        referenceDateIso: referenceDate?.toISOString(),
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
      },
    );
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
