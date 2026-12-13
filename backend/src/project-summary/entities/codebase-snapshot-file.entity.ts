import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { CodebaseSnapshotEntity } from './codebase-snapshot.entity';

@Entity('codebase_snapshot_files')
@Index(['snapshotId', 'relativePath'], { unique: true })
@Index(['snapshotId', 'sha256'])
export class CodebaseSnapshotFileEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'snapshot_id', type: 'uuid' })
  snapshotId: string;

  @Column({ name: 'relative_path', type: 'varchar', length: 600 })
  relativePath: string;

  @Column({ type: 'varchar', length: 64 })
  sha256: string;

  @Column({ name: 'size_bytes', type: 'integer', default: 0 })
  sizeBytes: number;

  @Column({ name: 'mtime_ms', type: 'bigint', default: 0 })
  mtimeMs: string;

  @Column({ name: 'is_text', type: 'boolean', default: true })
  isText: boolean;

  @Column({ name: 'compressed_content', type: 'text', nullable: true })
  compressedContent: string | null;

  @ManyToOne(() => CodebaseSnapshotEntity, (snapshot) => snapshot.files, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'snapshot_id' })
  snapshot: CodebaseSnapshotEntity;
}
