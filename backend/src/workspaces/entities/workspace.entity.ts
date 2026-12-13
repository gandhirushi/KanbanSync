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
import { UserEntity } from '../../users/entities/user.entity';
import { WorkspaceMemberEntity } from './workspace-member.entity';
import { BoardEntity } from '../../boards/entities/board.entity';
import { ActivityLogEntity } from '../../activity-logs/entities/activity-log.entity';

export interface WorkspaceRepositoryConfig {
  localPath: string;
  label?: string | null;
  branch?: string | null;
  updatedAt?: string;
  updatedBy?: string;
}

@Entity('workspaces')
export class WorkspaceEntity extends AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Index({ unique: true })
  @Column({ unique: true })
  slug: string;

  @Column({ nullable: true, type: 'text' })
  description: string | null;

  @Column({ name: 'repository_config', type: 'jsonb', nullable: true })
  repositoryConfig: WorkspaceRepositoryConfig | null;

  @Index()
  @Column({ name: 'owner_id', type: 'uuid' })
  ownerId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'owner_id' })
  owner: UserEntity;

  @OneToMany(() => WorkspaceMemberEntity, (member) => member.workspace, {
    cascade: true,
  })
  members: WorkspaceMemberEntity[];

  @OneToMany(() => BoardEntity, (board) => board.workspace, { cascade: true })
  boards: BoardEntity[];

  @OneToMany(() => ActivityLogEntity, (log) => log.workspace)
  activityLogs: ActivityLogEntity[];
}
