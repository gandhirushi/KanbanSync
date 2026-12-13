import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { AuditableEntity } from '../../common/entities/auditable.entity';
import { BoardEntity } from '../../boards/entities/board.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';

@Entity('columns')
@Index(['boardId', 'position'])
@Index(['boardId', 'isArchived', 'position'])
export class ColumnEntity extends AuditableEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'board_id', type: 'uuid' })
  boardId: string;

  @Column()
  title: string;

  @Column({ type: 'double precision' })
  position: number;

  @Column({ type: 'varchar', nullable: true })
  color: string | null;

  @Column({ name: 'is_archived', default: false })
  isArchived: boolean;

  @ManyToOne(() => BoardEntity, (board) => board.columns, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'board_id' })
  board: BoardEntity;

  @OneToMany(() => TaskEntity, (task) => task.column, { cascade: true })
  tasks: TaskEntity[];
}
