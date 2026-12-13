import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { CodebaseSnapshotFileEntity } from './codebase-snapshot-file.entity';

export type CodebaseSnapshotTriggerSource = 'manual' | 'summary' | 'scheduled';

@Entity('codebase_snapshots')
@Index(['workspaceId', 'capturedAt'])
@Index(['workspaceId', 'rootPathHash', 'capturedAt'])
export class CodebaseSnapshotEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId: string;

  @Column({ name: 'root_path_hash', type: 'varchar', length: 64 })
  rootPathHash: string;

  @Column({
    name: 'trigger_source',
    type: 'varchar',
    length: 24,
    default: 'summary',
  })
  triggerSource: CodebaseSnapshotTriggerSource;

  @Column({ name: 'tree_hash', type: 'varchar', length: 64 })
  treeHash: string;

  @Column({ name: 'file_count', type: 'integer', default: 0 })
  fileCount: number;

  @Column({ name: 'total_bytes', type: 'bigint', default: 0 })
  totalBytes: string;

  @Column({ type: 'jsonb', nullable: true })
  meta: Record<string, any> | null;

  @CreateDateColumn({ name: 'captured_at', type: 'timestamptz' })
  capturedAt: Date;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceEntity;

  @OneToMany(() => CodebaseSnapshotFileEntity, (file) => file.snapshot, {
    cascade: true,
  })
  files: CodebaseSnapshotFileEntity[];
}
