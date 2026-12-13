import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { AiToolExecutionStatus } from '../interfaces/ai-assistant.interface';
import { AiConversationEntity } from './ai-conversation.entity';

@Entity('ai_tool_executions')
@Index(['conversationId', 'createdAt'])
@Index(['userId', 'status'])
@Index(['workspaceId', 'createdAt'])
export class AiToolExecutionEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'conversation_id', type: 'uuid' })
  conversationId: string;

  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'workspace_id', type: 'uuid', nullable: true })
  workspaceId: string | null;

  @Column({ name: 'tool_name', type: 'varchar', length: 80 })
  toolName: string;

  @Column({ name: 'arguments_json', type: 'jsonb', default: () => "'{}'::jsonb" })
  argumentsJson: Record<string, any>;

  @Column({
    type: 'enum',
    enum: AiToolExecutionStatus,
    default: AiToolExecutionStatus.EXECUTED,
  })
  status: AiToolExecutionStatus;

  @Column({ name: 'result_summary', type: 'jsonb', nullable: true })
  resultSummary: Record<string, any> | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ name: 'duration_ms', type: 'int', nullable: true })
  durationMs: number | null;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt: Date | null;

  @Column({ name: 'executed_at', type: 'timestamptz', nullable: true })
  executedAt: Date | null;

  @ManyToOne(() => AiConversationEntity, (conv) => conv.toolExecutions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'conversation_id' })
  conversation: AiConversationEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;

  @ManyToOne(() => WorkspaceEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceEntity | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
