import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ActivityAction } from '../../shared/enums/activity-action.enum';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { BoardEntity } from '../../boards/entities/board.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { UserEntity } from '../../users/entities/user.entity';

@Entity('activity_logs')
@Index(['boardId', 'createdAt'])
@Index(['workspaceId', 'createdAt'])
export class ActivityLogEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'workspace_id', type: 'uuid', nullable: true })
  workspaceId: string | null;

  @Index()
  @Column({ name: 'board_id', type: 'uuid', nullable: true })
  boardId: string | null;

  @Index()
  @Column({ name: 'task_id', type: 'uuid', nullable: true })
  taskId: string | null;

  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({
    type: 'enum',
    enum: ActivityAction,
  })
  action: ActivityAction;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, any> | null;

  @ManyToOne(() => WorkspaceEntity, (ws) => ws.activityLogs, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceEntity | null;

  @ManyToOne(() => BoardEntity, (board) => board.activityLogs, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'board_id' })
  board: BoardEntity | null;

  @ManyToOne(() => TaskEntity, (task) => task.activityLogs, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'task_id' })
  task: TaskEntity | null;

  @ManyToOne(() => UserEntity, (user) => user.activityLogs, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
