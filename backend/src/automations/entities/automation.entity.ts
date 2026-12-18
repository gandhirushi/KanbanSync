import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AuditableEntity } from '../../common/entities/auditable.entity';
import { AiConversationEntity } from '../../ai-assistant/entities/ai-conversation.entity';
import { BoardEntity } from '../../boards/entities/board.entity';
import { UserEntity } from '../../users/entities/user.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import {
  AutomationActionConfig,
  AutomationActionType,
  AutomationExecutionStatus,
  AutomationFrequency,
  AutomationSourceMode,
  AutomationTriggerType,
} from '../interfaces/automation.interface';
import { AutomationExecutionEntity } from './automation-execution.entity';

@Entity('automations')
@Index(['userId', 'createdAt'])
@Index(['workspaceId', 'createdAt'])
@Index(['isEnabled', 'nextRunAt'])
export class AutomationEntity extends AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Index()
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId: string;

  @Index()
  @Column({ name: 'board_id', type: 'uuid', nullable: true })
  boardId: string | null;

  @Column({ name: 'conversation_id', type: 'uuid', nullable: true })
  conversationId: string | null;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    name: 'source_mode',
    type: 'enum',
    enum: AutomationSourceMode,
    default: AutomationSourceMode.NATURAL_LANGUAGE,
  })
  sourceMode: AutomationSourceMode;

  @Column({
    name: 'action_type',
    type: 'enum',
    enum: AutomationActionType,
    default: AutomationActionType.SEND_PROJECT_REPORT,
  })
  actionType: AutomationActionType;

  @Column({ name: 'action_config', type: 'jsonb' })
  actionConfig: AutomationActionConfig & Record<string, any>;

  @Column({
    name: 'trigger_type',
    type: 'varchar',
    length: 24,
    default: AutomationTriggerType.SCHEDULED,
  })
  triggerType: AutomationTriggerType;

  @Column({ type: 'varchar', length: 24 })
  frequency: AutomationFrequency;

  @Column({ name: 'execution_time', type: 'varchar', length: 5 })
  executionTime: string;

  @Column({ type: 'varchar', length: 64, default: 'UTC' })
  timezone: string;

  @Column({ name: 'day_of_week', type: 'smallint', nullable: true })
  dayOfWeek: number | null;

  @Column({ name: 'day_of_month', type: 'smallint', nullable: true })
  dayOfMonth: number | null;

  @Column({ name: 'custom_days_of_week', type: 'jsonb', nullable: true })
  customDaysOfWeek: number[] | null;

  @Column({ name: 'custom_interval_days', type: 'smallint', nullable: true })
  customIntervalDays: number | null;

  @Column({ name: 'start_date', type: 'varchar', length: 10, nullable: true })
  startDate: string | null;

  @Column({ name: 'end_date', type: 'varchar', length: 10, nullable: true })
  endDate: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  recipients: string[];

  @Column({ name: 'cc_emails', type: 'jsonb', default: () => "'[]'::jsonb" })
  ccEmails: string[];

  @Column({ name: 'is_enabled', type: 'boolean', default: true })
  isEnabled: boolean;

  @Column({ name: 'next_run_at', type: 'timestamptz', nullable: true })
  nextRunAt: Date | null;

  @Column({ name: 'last_run_at', type: 'timestamptz', nullable: true })
  lastRunAt: Date | null;

  @Column({ name: 'last_status', type: 'varchar', length: 32, nullable: true })
  lastStatus: AutomationExecutionStatus | null;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceEntity;

  @ManyToOne(() => BoardEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'board_id' })
  board: BoardEntity | null;

  @ManyToOne(() => AiConversationEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'conversation_id' })
  conversation: AiConversationEntity | null;

  @OneToMany(() => AutomationExecutionEntity, (exec) => exec.automation, {
    cascade: true,
  })
  executions: AutomationExecutionEntity[];
}
