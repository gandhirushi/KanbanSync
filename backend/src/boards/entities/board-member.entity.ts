import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { AuditableEntity } from '../../common/entities/auditable.entity';
import { BoardRole } from '../../shared/enums/board-role.enum';
import { UserEntity } from '../../users/entities/user.entity';
import { BoardEntity } from './board.entity';

@Entity('board_members')
@Unique(['boardId', 'userId'])
export class BoardMemberEntity extends AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'board_id', type: 'uuid' })
  boardId: string;

  @Index()
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({
    type: 'enum',
    enum: BoardRole,
    default: BoardRole.MEMBER,
  })
  role: BoardRole;

  @ManyToOne(() => BoardEntity, (board) => board.members, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'board_id' })
  board: BoardEntity;

  @ManyToOne(() => UserEntity, (user) => user.boardMemberships, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'user_id' })
  user: UserEntity;

  @CreateDateColumn({ name: 'joined_at', type: 'timestamptz' })
  joinedAt: Date;
}
