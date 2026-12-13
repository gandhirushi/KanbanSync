import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { TimestampedEntity } from '../../common/entities/timestamped.entity';
import { BoardViewType } from '../../shared/enums/board-view-type.enum';
import { BoardEntity } from './board.entity';
import { UserEntity } from '../../users/entities/user.entity';

@Entity('board_view_preferences')
@Unique(['boardId', 'userId'])
export class BoardViewPreferenceEntity extends TimestampedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'board_id', type: 'uuid' })
  boardId: string;

  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({
    name: 'view_type',
    type: 'enum',
    enum: BoardViewType,
    default: BoardViewType.KANBAN,
  })
  viewType: BoardViewType;

  @ManyToOne(() => BoardEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'board_id' })
  board: BoardEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;
}
