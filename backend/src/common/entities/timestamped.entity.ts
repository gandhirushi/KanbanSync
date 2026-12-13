import { CreateDateColumn, UpdateDateColumn } from 'typeorm';

/**
 * Reusable abstract base entity providing standardized timestamp audit columns.
 * Used directly by tables that need timestamps without user-actor foreign keys (e.g. `users`),
 * and extended by `AuditableEntity`.
 */
export abstract class TimestampedEntity {
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
