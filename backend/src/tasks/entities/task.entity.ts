import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  VersionColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { AuditableEntity } from '../../common/entities/auditable.entity';
import { TaskPriority } from '../../shared/enums/task-priority.enum';
import { BoardEntity } from '../../boards/entities/board.entity';
import { ColumnEntity } from '../../columns/entities/column.entity';
import { TaskAssigneeEntity } from './task-assignee.entity';
import { CommentEntity } from '../../comments/entities/comment.entity';
import { ActivityLogEntity } from '../../activity-logs/entities/activity-log.entity';

@Entity('tasks')
@Index(['columnId', 'position'])
@Index(['boardId', 'isArchived', 'position'])
@Index(['columnId', 'isArchived', 'position'])
@Index(['boardId', 'isArchived', 'completedAt'])
export class TaskEntity extends AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'board_id', type: 'uuid' })
  boardId: string;

  @Index()
  @Column({ name: 'column_id', type: 'uuid' })
  columnId: string;

  @Column()
  title: string;

  @Column({ nullable: true, type: 'text' })
  description: string | null;

  @Column({ type: 'double precision' })
  position: number;

  @Column({
    type: 'enum',
    enum: TaskPriority,
    default: TaskPriority.MEDIUM,
  })
  priority: TaskPriority;

  @Column({ name: 'due_date', nullable: true, type: 'timestamptz' })
  dueDate: Date | null;

  @Column({ name: 'completed_at', nullable: true, type: 'timestamptz' })
  completedAt: Date | null;

  @VersionColumn({ name: 'version' })
  version: number;

  @Column({ name: 'is_archived', default: false })
  isArchived: boolean;

  /**
   * Backwards-compatible alias for inherited `createdBy` (`created_by_id` column).
   * Not a separate database column.
   */
  get createdById(): string | null | undefined {
    return this.createdBy;
  }

  set createdById(value: string | null | undefined) {
    this.createdBy = value ?? null;
  }

  @ManyToOne(() => BoardEntity, (board) => board.tasks, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'board_id' })
  board: BoardEntity;

  @ManyToOne(() => ColumnEntity, (column) => column.tasks, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'column_id' })
  column: ColumnEntity;

  @OneToMany(() => TaskAssigneeEntity, (ta) => ta.task, { cascade: true })
  assignees: TaskAssigneeEntity[];

  @OneToMany(() => CommentEntity, (comment) => comment.task, { cascade: true })
  comments: CommentEntity[];

  @OneToMany(() => ActivityLogEntity, (log) => log.task)
  activityLogs: ActivityLogEntity[];
}
