import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  AutomationExecutionStatus,
  AutomationExecutionTriggerSource,
} from '../interfaces/automation.interface';
import { AutomationEntity } from './automation.entity';

@Entity('automation_executions')
@Index(['automationId', 'createdAt'])
@Index(['automationId', 'scheduledFor'], {
  unique: true,
  where: '"scheduled_for" IS NOT NULL',
})
export class AutomationExecutionEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'automation_id', type: 'uuid' })
  automationId: string;

  @Column({ name: 'trigger_source', type: 'varchar', length: 24 })
  triggerSource: AutomationExecutionTriggerSource;

  @Column({ type: 'varchar', length: 32 })
  status: AutomationExecutionStatus;

  @Column({ name: 'scheduled_for', type: 'timestamptz', nullable: true })
  scheduledFor: Date | null;

  @Column({
    name: 'started_at',
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  startedAt: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @Column({ name: 'recipient_count', type: 'integer', default: 0 })
  recipientCount: number;

  @Column({ name: 'result_summary', type: 'jsonb', nullable: true })
  resultSummary: Record<string, any> | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ type: 'integer', default: 1 })
  attempt: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => AutomationEntity, (automation) => automation.executions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'automation_id' })
  automation: AutomationEntity;
}
