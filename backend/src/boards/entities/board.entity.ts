import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { AuditableEntity } from '../../common/entities/auditable.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { BoardMemberEntity } from './board-member.entity';
import { ColumnEntity } from '../../columns/entities/column.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { ActivityLogEntity } from '../../activity-logs/entities/activity-log.entity';

@Entity('boards')
@Index(['workspaceId', 'isArchived'])
export class BoardEntity extends AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId: string;

  @Column()
  title: string;

  @Column({ nullable: true, type: 'text' })
  description: string | null;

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

  @ManyToOne(() => WorkspaceEntity, (workspace) => workspace.boards, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceEntity;

  @OneToMany(() => BoardMemberEntity, (member) => member.board, {
    cascade: true,
  })
  members: BoardMemberEntity[];

  @OneToMany(() => ColumnEntity, (column) => column.board, { cascade: true })
  columns: ColumnEntity[];

  @OneToMany(() => TaskEntity, (task) => task.board)
  tasks: TaskEntity[];

  @OneToMany(() => ActivityLogEntity, (log) => log.board)
  activityLogs: ActivityLogEntity[];
}
