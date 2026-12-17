import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { AuditableEntity } from '../../common/entities/auditable.entity';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { WorkspaceInvitationStatus } from '../../shared/enums/workspace-invitation-status.enum';
import { WorkspaceEntity } from './workspace.entity';
import { UserEntity } from '../../users/entities/user.entity';

@Entity('workspace_invitations')
@Index(
  'UQ_workspace_invitations_active_pending',
  ['workspaceId', 'invitedEmail'],
  { unique: true, where: `"status" = 'PENDING'` },
)
export class WorkspaceInvitationEntity extends AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId: string;

  @Index()
  @Column({ name: 'invited_by_user_id', type: 'uuid' })
  invitedByUserId: string;

  @Index()
  @Column({ name: 'invited_email', type: 'varchar', length: 320 })
  invitedEmail: string;

  @Column({
    type: 'enum',
    enum: WorkspaceRole,
    default: WorkspaceRole.MEMBER,
  })
  role: WorkspaceRole;

  @Index({ unique: true })
  @Column({ name: 'token_hash', type: 'varchar', length: 64, unique: true })
  tokenHash: string;

  @Index()
  @Column({
    type: 'enum',
    enum: WorkspaceInvitationStatus,
    default: WorkspaceInvitationStatus.PENDING,
  })
  status: WorkspaceInvitationStatus;

  @Column({ name: 'personal_message', type: 'text', nullable: true })
  personalMessage: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt: Date | null;

  @Column({ name: 'accepted_by_user_id', type: 'uuid', nullable: true })
  acceptedByUserId: string | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'invited_by_user_id' })
  invitedBy: UserEntity;

  @ManyToOne(() => UserEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'accepted_by_user_id' })
  acceptedBy: UserEntity | null;
}
