import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConnectionOptions as BullConnectionOptions,
  Job as BullJob,
  Queue as BullQueue,
  Worker as BullWorker,
} from 'bullmq';
import { LessThanOrEqual, Repository } from 'typeorm';
import { RedisService } from '../../redis/redis.service';
import { AutomationExecutionEntity } from '../entities/automation-execution.entity';
import { AutomationEntity } from '../entities/automation.entity';
import {
  AutomationExecutionStatus,
  AutomationExecutionTriggerSource,
} from '../interfaces/automation.interface';
import { computeAutomationNextRunAt } from '../utils/automation-schedule.util';
import { AutomationExecutionService } from './automation-execution.service';

export const AUTOMATIONS_QUEUE_NAME = 'kanban-automations';
export const AUTOMATIONS_SWEEP_SCHEDULER_ID = 'automations-due-sweep';
export const JOB_SWEEP_DUE_AUTOMATIONS = 'sweep-due-automations';
export const JOB_EXECUTE_AUTOMATION = 'execute-automation';

export interface SweepAutomationsPayload {
  trigger: 'scheduled' | 'manual';
}

export interface ExecuteAutomationJobPayload {
  automationId: string;
  executionId: string;
  triggerSource: AutomationExecutionTriggerSource;
  scheduledForIso: string | null;
}

export type AutomationJobPayload =
  | SweepAutomationsPayload
  | ExecuteAutomationJobPayload;

@Injectable()
export class AutomationSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(AutomationSchedulerService.name);
  private queue: BullQueue<AutomationJobPayload, any> | null = null;
  private worker: BullWorker<AutomationJobPayload, any> | null = null;
  private isSweeping = false;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(AutomationEntity)
    private readonly automationRepo: Repository<AutomationEntity>,
    @InjectRepository(AutomationExecutionEntity)
    private readonly executionRepo: Repository<AutomationExecutionEntity>,
    private readonly executionService: AutomationExecutionService,
    private readonly redisService: RedisService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const nodeEnv = this.configService.get<string>('nodeEnv', 'development');
    if (nodeEnv === 'test') {
      this.logger.log('Automation BullMQ scheduler disabled in test mode.');
      return;
    }

    const connection = this.buildRedisConnectionOptions();

    try {
      this.queue = new BullQueue<AutomationJobPayload, any>(
        AUTOMATIONS_QUEUE_NAME,
        {
          connection,
          defaultJobOptions: {
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 15000,
            },
            removeOnComplete: { count: 200 },
            removeOnFail: { count: 200 },
          },
        },
      );

      this.queue.on('error', (err) => {
        this.logger.error(`Automations BullMQ Queue error: ${err.message}`);
      });

      this.worker = new BullWorker<AutomationJobPayload, any>(
        AUTOMATIONS_QUEUE_NAME,
        async (job) => this.handleJob(job),
        {
          connection,
          concurrency: 2,
        },
      );

      this.worker.on('failed', (job, err) => {
        this.logger.error(
          `Automation job ${job?.name ?? 'unknown'} (${job?.id ?? 'unknown'}, attempt ${job?.attemptsMade ?? 0}) failed: ${err.message}`,
        );
      });

      this.worker.on('error', (err) => {
        this.logger.error(`Automations BullMQ Worker error: ${err.message}`);
      });

      await this.queue.upsertJobScheduler(
        AUTOMATIONS_SWEEP_SCHEDULER_ID,
        {
          pattern: '* * * * *',
          tz: 'UTC',
          immediately: false,
        },
        {
          name: JOB_SWEEP_DUE_AUTOMATIONS,
          data: { trigger: 'scheduled' },
          opts: {
            attempts: 1,
            removeOnComplete: { count: 50 },
            removeOnFail: { count: 50 },
          },
        },
      );

      this.logger.log(
        `Automation BullMQ scheduler active (queue="${AUTOMATIONS_QUEUE_NAME}", sweep="* * * * *")`,
      );
    } catch (err: any) {
      this.logger.error(
        `Failed to initialize Automation BullMQ scheduler: ${err?.message || err}`,
      );
    }
  }

  async handleJob(
    job: Pick<
      BullJob<AutomationJobPayload, any>,
      'id' | 'name' | 'data' | 'attemptsMade'
    >,
  ): Promise<any> {
    if (job.name === JOB_SWEEP_DUE_AUTOMATIONS) {
      return this.sweepDueAutomations();
    }
    if (job.name === JOB_EXECUTE_AUTOMATION) {
      const payload = job.data as ExecuteAutomationJobPayload;
      return this.processAutomationJob(payload, (job.attemptsMade || 0) + 1);
    }
    this.logger.warn(`Ignoring unknown automation job: ${job.name}`);
    return {};
  }

  async sweepDueAutomations(now: Date = new Date()): Promise<{
    scanned: number;
    enqueued: number;
  }> {
    if (this.isSweeping) {
      return { scanned: 0, enqueued: 0 };
    }
    this.isSweeping = true;

    try {
      const dueAutomations = await this.automationRepo.find({
        where: {
          isEnabled: true,
          nextRunAt: LessThanOrEqual(now),
        },
        order: { nextRunAt: 'ASC' },
        take: 50,
      });

      let enqueued = 0;

      for (const automation of dueAutomations) {
        if (!automation.nextRunAt || !automation.isEnabled) continue;

        const scheduledFor = automation.nextRunAt;
        const slotKey = scheduledFor.toISOString();
        const lockKey = `lock:automation:${automation.id}:${slotKey}`;

        const locked = await this.tryAcquireRedisLock(lockKey, 120);
        if (!locked) continue;

        const advanceFrom = new Date(
          Math.max(now.getTime(), scheduledFor.getTime() + 1000),
        );
        const nextRunAt = computeAutomationNextRunAt(
          {
            frequency: automation.frequency,
            executionTime: automation.executionTime,
            timezone: automation.timezone,
            dayOfWeek: automation.dayOfWeek,
            dayOfMonth: automation.dayOfMonth,
            customDaysOfWeek: automation.customDaysOfWeek,
            customIntervalDays: automation.customIntervalDays,
            startDate: automation.startDate,
            endDate: automation.endDate,
          },
          advanceFrom,
        );

        // Optimistic atomic claim: only one worker can advance this exact nextRunAt slot
        const claimResult = await this.automationRepo
          .createQueryBuilder()
          .update(AutomationEntity)
          .set({
            nextRunAt,
            ...(nextRunAt === null ? { isEnabled: false } : {}),
          })
          .where('id = :id', { id: automation.id })
          .andWhere('is_enabled = :enabled', { enabled: true })
          .andWhere('next_run_at = :expected', { expected: scheduledFor })
          .execute();

        if (!claimResult.affected || claimResult.affected === 0) {
          continue;
        }

        let execution: AutomationExecutionEntity;
        try {
          execution = await this.executionRepo.save(
            this.executionRepo.create({
              automationId: automation.id,
              triggerSource: AutomationExecutionTriggerSource.SCHEDULED,
              status: AutomationExecutionStatus.PROCESSING,
              scheduledFor,
              startedAt: new Date(),
              recipientCount:
                (automation.recipients?.length ?? 0) +
                (automation.ccEmails?.length ?? 0),
              attempt: 1,
            }),
          );
        } catch {
          // Unique partial index (automation_id, scheduled_for) guarantees zero duplicates
          this.logger.debug(
            `Skipped duplicate execution slot for automation ${automation.id} at ${slotKey}`,
          );
          continue;
        }

        const payload: ExecuteAutomationJobPayload = {
          automationId: automation.id,
          executionId: execution.id,
          triggerSource: AutomationExecutionTriggerSource.SCHEDULED,
          scheduledForIso: slotKey,
        };

        if (this.queue) {
          await this.queue.add(JOB_EXECUTE_AUTOMATION, payload, {
            jobId: `automation-${automation.id}-${scheduledFor.getTime()}`,
          });
        } else {
          await this.processAutomationJob(payload, 1);
        }

        enqueued += 1;
      }

      return { scanned: dueAutomations.length, enqueued };
    } finally {
      this.isSweeping = false;
    }
  }

  async processAutomationJob(
    payload: ExecuteAutomationJobPayload,
    attempt = 1,
  ): Promise<any> {
    const automation = await this.automationRepo.findOne({
      where: { id: payload.automationId },
    });

    if (!automation) {
      return { skipped: true, reason: 'Automation deleted' };
    }

    if (
      payload.triggerSource === AutomationExecutionTriggerSource.SCHEDULED &&
      !automation.isEnabled
    ) {
      await this.executionRepo.update(payload.executionId, {
        status: AutomationExecutionStatus.SKIPPED,
        finishedAt: new Date(),
        errorMessage: 'Automation disabled before execution.',
      });
      return { skipped: true, reason: 'Automation disabled before execution' };
    }

    const outcome = await this.executionService.executeAutomation(
      automation,
      payload.executionId,
      {
        triggerSource: payload.triggerSource,
        referenceInstant: payload.scheduledForIso
          ? new Date(payload.scheduledForIso)
          : new Date(),
        attempt,
      },
    );

    if (
      outcome.status === AutomationExecutionStatus.FAILED &&
      payload.triggerSource === AutomationExecutionTriggerSource.SCHEDULED &&
      attempt < 3
    ) {
      // Throwing lets BullMQ retry with exponential backoff on transient failures
      throw new Error(outcome.message);
    }

    return outcome;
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

  private async tryAcquireRedisLock(
    key: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    try {
      const client = this.redisService.getClient();
      const result = await client.set(key, '1', 'EX', ttlSeconds, 'NX');
      return result === 'OK';
    } catch {
      return true;
    }
  }

  private buildRedisConnectionOptions(): BullConnectionOptions {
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
