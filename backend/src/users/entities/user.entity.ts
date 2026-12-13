import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  Index,
} from 'typeorm';
import { TimestampedEntity } from '../../common/entities/timestamped.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { BoardMemberEntity } from '../../boards/entities/board-member.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { TaskAssigneeEntity } from '../../tasks/entities/task-assignee.entity';
import { CommentEntity } from '../../comments/entities/comment.entity';
import { NotificationEntity } from '../../notifications/entities/notification.entity';
import { ActivityLogEntity } from '../../activity-logs/entities/activity-log.entity';

@Entity('users')
export class UserEntity extends TimestampedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ unique: true })
  email: string;

  @Column({ name: 'password_hash', select: false })
  passwordHash: string;

  @Column()
  name: string;

  @Column({ name: 'avatar_url', nullable: true, type: 'text' })
  avatarUrl: string | null;

  @Column({ nullable: true, type: 'text' })
  bio: string | null;

  @Column({ name: 'refresh_token', nullable: true, type: 'text', select: false })
  refreshToken: string | null;

  @OneToMany(() => WorkspaceMemberEntity, (wm) => wm.user, { cascade: true })
  workspaceMemberships: WorkspaceMemberEntity[];

  @OneToMany(() => BoardMemberEntity, (bm) => bm.user, { cascade: true })
  boardMemberships: BoardMemberEntity[];

  @OneToMany(() => TaskEntity, (task) => task.creator)
  createdTasks: TaskEntity[];

  @OneToMany(() => TaskAssigneeEntity, (ta) => ta.user)
  assignedTasks: TaskAssigneeEntity[];

  @OneToMany(() => CommentEntity, (comment) => comment.author)
  comments: CommentEntity[];

  @OneToMany(() => NotificationEntity, (notification) => notification.user)
  notifications: NotificationEntity[];

  @OneToMany(() => ActivityLogEntity, (log) => log.user)
  activityLogs: ActivityLogEntity[];
}
