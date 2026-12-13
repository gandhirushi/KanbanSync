import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { TimestampedEntity } from '../../common/entities/timestamped.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { BoardEntity } from '../../boards/entities/board.entity';
import type { ReportDataPayload } from '../interfaces/report-data.interface';

@Entity('report_snapshots')
@Index(['workspaceId', 'createdAt'])
export class ReportSnapshotEntity extends TimestampedEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId: string;

  @Index()
  @Column({ name: 'board_id', type: 'uuid', nullable: true })
  boardId: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  name: string | null;

  @Column({ type: 'jsonb' })
  data: ReportDataPayload;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceEntity;

  @ManyToOne(() => BoardEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'board_id' })
  board: BoardEntity | null;
}
