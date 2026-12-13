import { AuditContextService } from './audit-context.service';

export const AUDIT_FIELD_NAMES = [
  'createdAt',
  'updatedAt',
  'createdBy',
  'updatedBy',
  'createdById',
  'updatedById',
] as const;

/**
 * Models in Prisma schema that carry full 4-field user audit tracking.
 */
export const AUDITABLE_PRISMA_MODELS = new Set([
  'Workspace',
  'WorkspaceMember',
  'Board',
  'BoardMember',
  'Column',
  'Task',
  'Comment',
]);

/**
 * Strips any audit fields from untrusted input payloads (e.g. HTTP request bodies)
 * so clients can never spoof `createdBy`, `updatedBy`, `createdAt`, or `updatedAt`.
 */
export function stripUntrustedAuditFields<T extends Record<string, any>>(
  payload: T,
): Omit<T, (typeof AUDIT_FIELD_NAMES)[number]> {
  if (!payload || typeof payload !== 'object') {
    return payload;
  }
  const sanitized: Record<string, any> = { ...payload };
  for (const field of AUDIT_FIELD_NAMES) {
    delete sanitized[field];
  }
  return sanitized as Omit<T, (typeof AUDIT_FIELD_NAMES)[number]>;
}

/**
 * Builds standardized audit fields for record creation (usable with Prisma, raw SQL, or seeds).
 */
export function buildCreateAuditFields(
  userId: string | null = AuditContextService.getCurrentUserId(),
  now: Date = new Date(),
): {
  createdAt: Date;
  updatedAt: Date;
  createdBy: string | null;
  updatedBy: string | null;
} {
  const actorId = userId ?? null;
  return {
    createdAt: now,
    updatedAt: now,
    createdBy: actorId,
    updatedBy: actorId,
  };
}

/**
 * Builds standardized audit fields for record updates.
 * Intentionally omits `createdAt` and `createdBy` so original creation metadata is preserved.
 */
export function buildUpdateAuditFields(
  userId: string | null = AuditContextService.getCurrentUserId(),
  now: Date = new Date(),
): {
  updatedAt: Date;
  updatedBy?: string | null;
} {
  const result: { updatedAt: Date; updatedBy?: string | null } = {
    updatedAt: now,
  };
  if (userId) {
    result.updatedBy = userId;
  }
  return result;
}

/**
 * Reusable Prisma Client Extension definition that mirrors `AuditSubscriber` behavior
 * whenever Prisma Client is used. Automatically populates `createdAt`, `updatedAt`,
 * `createdBy`, and `updatedBy` on auditable models while protecting creation fields on update.
 */
export function createPrismaAuditExtension(
  getUserId: () => string | null = () => AuditContextService.getCurrentUserId(),
) {
  return {
    name: 'kanban-audit-fields',
    query: {
      $allModels: {
        async create({ model, args, query }: any) {
          if (AUDITABLE_PRISMA_MODELS.has(model) && args?.data) {
            const actorId = getUserId();
            const cleanData = stripUntrustedAuditFields(args.data);
            args.data = {
              ...cleanData,
              ...buildCreateAuditFields(actorId),
            };
          }
          return query(args);
        },
        async createMany({ model, args, query }: any) {
          if (AUDITABLE_PRISMA_MODELS.has(model) && args?.data) {
            const actorId = getUserId();
            const audit = buildCreateAuditFields(actorId);
            if (Array.isArray(args.data)) {
              args.data = args.data.map((item: any) => ({
                ...stripUntrustedAuditFields(item),
                ...audit,
              }));
            } else {
              args.data = {
                ...stripUntrustedAuditFields(args.data),
                ...audit,
              };
            }
          }
          return query(args);
        },
        async update({ model, args, query }: any) {
          if (AUDITABLE_PRISMA_MODELS.has(model) && args?.data) {
            const actorId = getUserId();
            const cleanData = stripUntrustedAuditFields(args.data);
            args.data = {
              ...cleanData,
              ...buildUpdateAuditFields(actorId),
            };
          }
          return query(args);
        },
        async updateMany({ model, args, query }: any) {
          if (AUDITABLE_PRISMA_MODELS.has(model) && args?.data) {
            const actorId = getUserId();
            const cleanData = stripUntrustedAuditFields(args.data);
            args.data = {
              ...cleanData,
              ...buildUpdateAuditFields(actorId),
            };
          }
          return query(args);
        },
        async upsert({ model, args, query }: any) {
          if (AUDITABLE_PRISMA_MODELS.has(model)) {
            const actorId = getUserId();
            if (args?.create) {
              args.create = {
                ...stripUntrustedAuditFields(args.create),
                ...buildCreateAuditFields(actorId),
              };
            }
            if (args?.update) {
              args.update = {
                ...stripUntrustedAuditFields(args.update),
                ...buildUpdateAuditFields(actorId),
              };
            }
          }
          return query(args);
        },
      },
    },
  };
}
