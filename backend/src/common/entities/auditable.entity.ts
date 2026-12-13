import { Column, Index, JoinColumn, ManyToOne } from 'typeorm';
import { TimestampedEntity } from './timestamped.entity';
import type { UserEntity } from '../../users/entities/user.entity';

/**
 * Reusable abstract base entity providing the full standardized audit fields:
 * - `createdAt`  (`created_at`)
 * - `updatedAt`  (`updated_at`)
 * - `createdBy`  (`created_by_id`, nullable FK -> users.id ON DELETE SET NULL)
 * - `updatedBy`  (`updated_by_id`, nullable FK -> users.id ON DELETE SET NULL)
 *
 * Uses TypeORM string entity target (`'UserEntity'`) + `import type` to avoid
 * runtime circular dependencies between `UserEntity` and domain entities.
 */
export abstract class AuditableEntity extends TimestampedEntity {
  @Index()
  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdBy?: string | null;

  @Index()
  @Column({ name: 'updated_by_id', type: 'uuid', nullable: true })
  updatedBy?: string | null;

  @ManyToOne('UserEntity', { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by_id' })
  creator?: UserEntity | null;

  @ManyToOne('UserEntity', { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by_id' })
  updater?: UserEntity | null;
}
