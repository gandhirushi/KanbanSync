import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { AuditableEntity } from '../../common/entities/auditable.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { UserEntity } from '../../users/entities/user.entity';
import type { MentionedUserSummary } from '../utils/comment-mentions.util';

@Entity('comments')
@Index(['taskId', 'createdAt'])
export class CommentEntity extends AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'task_id', type: 'uuid' })
  taskId: string;

  @Index()
  @Column({ name: 'author_id', type: 'uuid' })
  authorId: string;

  @Column({ type: 'text' })
  content: string;

  @Column({
    name: 'mentioned_user_ids',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  mentionedUserIds: string[];

  /**
   * Dynamically resolved user profiles for `mentionedUserIds` (not stored in DB).
   * Hydrated from the `users` table on read so display names stay up to date.
   */
  mentionedUsers?: MentionedUserSummary[];

  @ManyToOne(() => TaskEntity, (task) => task.comments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'task_id' })
  task: TaskEntity;

  @ManyToOne(() => UserEntity, (user) => user.comments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'author_id' })
  author: UserEntity;
}
