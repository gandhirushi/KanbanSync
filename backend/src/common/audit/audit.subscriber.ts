import {
  EntitySubscriberInterface,
  EventSubscriber,
  InsertEvent,
  UpdateEvent,
} from 'typeorm';
import { AuditableEntity } from '../entities/auditable.entity';
import { AuditContextService } from './audit-context.service';

/**
 * Checks whether a TypeORM target class or entity instance extends `AuditableEntity`.
 */
export function isAuditableTarget(target: unknown, entity?: unknown): boolean {
  if (entity instanceof AuditableEntity) {
    return true;
  }
  if (typeof target === 'function') {
    return (
      target === AuditableEntity ||
      target.prototype instanceof AuditableEntity
    );
  }
  return false;
}

/**
 * Reusable TypeORM subscriber that automatically populates and protects
 * standardized audit fields (`createdAt`, `updatedAt`, `createdBy`, `updatedBy`)
 * across all entities extending `AuditableEntity`.
 */
@EventSubscriber()
export class AuditSubscriber implements EntitySubscriberInterface {
  beforeInsert(event: InsertEvent<any>): void {
    const entity = event.entity;
    if (!entity || !isAuditableTarget(event.metadata?.target, entity)) {
      return;
    }

    const now = new Date();
    const actorId = AuditContextService.getCurrentUserId();

    if (!entity.createdAt) {
      entity.createdAt = now;
    }
    entity.updatedAt = entity.createdAt;

    if (actorId) {
      // Authenticated request always controls creator/updater (ignores untrusted payloads)
      entity.createdBy = actorId;
      entity.updatedBy = actorId;
    } else {
      // System/seed/background context: preserve explicit value if set, otherwise null
      entity.createdBy = entity.createdBy ?? null;
      entity.updatedBy = entity.updatedBy ?? entity.createdBy ?? null;
    }
  }

  beforeUpdate(event: UpdateEvent<any>): void {
    const entity = event.entity;
    if (!entity || !isAuditableTarget(event.metadata?.target, entity)) {
      return;
    }

    const now = new Date();
    const actorId = AuditContextService.getCurrentUserId();

    // Preserve original createdAt & createdBy on updates
    if (event.databaseEntity) {
      if (event.databaseEntity.createdAt !== undefined) {
        entity.createdAt = event.databaseEntity.createdAt;
      }
      if ('createdBy' in event.databaseEntity) {
        entity.createdBy = event.databaseEntity.createdBy;
      }
    } else {
      // For partial QueryBuilder / repository.update() calls without a loaded databaseEntity,
      // strip createdAt and createdBy so original creation audit info cannot be overwritten.
      delete entity.createdAt;
      delete entity.createdBy;
    }

    entity.updatedAt = now;

    if (actorId) {
      entity.updatedBy = actorId;
    }
  }
}
