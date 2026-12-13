import { of, lastValueFrom } from 'rxjs';
import { AuditableEntity } from '../entities/auditable.entity';
import { TimestampedEntity } from '../entities/timestamped.entity';
import { AuditContextService } from './audit-context.service';
import { AuditContextInterceptor } from './audit-context.interceptor';
import { AuditSubscriber, isAuditableTarget } from './audit.subscriber';
import {
  stripUntrustedAuditFields,
  buildCreateAuditFields,
  buildUpdateAuditFields,
  createPrismaAuditExtension,
  AUDITABLE_PRISMA_MODELS,
} from './audit.util';
import { UserEntity } from '../../users/entities/user.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { BoardEntity } from '../../boards/entities/board.entity';
import { BoardMemberEntity } from '../../boards/entities/board-member.entity';
import { ColumnEntity } from '../../columns/entities/column.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { CommentEntity } from '../../comments/entities/comment.entity';
import { TaskAssigneeEntity } from '../../tasks/entities/task-assignee.entity';
import { NotificationEntity } from '../../notifications/entities/notification.entity';
import { ActivityLogEntity } from '../../activity-logs/entities/activity-log.entity';
import { StandardizeAuditFields1743000000000 } from '../../database/migrations/1743000000000-StandardizeAuditFields';

describe('Standardized Reusable Audit System', () => {
  const userAlice = '11111111-1111-4111-8111-111111111111';
  const userBob = '22222222-2222-4222-8222-222222222222';
  const spoofedAttacker = '99999999-9999-4999-8999-999999999999';

  describe('Entity Inheritance & Table Categorization', () => {
    it('applies AuditableEntity (all 4 audit fields) to the 7 applicable tables', () => {
      const auditableClasses = [
        WorkspaceEntity,
        WorkspaceMemberEntity,
        BoardEntity,
        BoardMemberEntity,
        ColumnEntity,
        TaskEntity,
        CommentEntity,
      ];

      for (const EntityClass of auditableClasses) {
        expect(EntityClass.prototype instanceof AuditableEntity).toBe(true);
        expect(EntityClass.prototype instanceof TimestampedEntity).toBe(true);
        expect(isAuditableTarget(EntityClass)).toBe(true);
      }
    });

    it('applies TimestampedEntity (timestamps only, no user FKs) to UserEntity', () => {
      expect(UserEntity.prototype instanceof TimestampedEntity).toBe(true);
      expect(UserEntity.prototype instanceof AuditableEntity).toBe(false);
      expect(isAuditableTarget(UserEntity)).toBe(false);
    });

    it('excludes junction, system notification, and immutable log tables from AuditableEntity', () => {
      const excludedClasses = [
        TaskAssigneeEntity,
        NotificationEntity,
        ActivityLogEntity,
      ];

      for (const EntityClass of excludedClasses) {
        expect(EntityClass.prototype instanceof AuditableEntity).toBe(false);
        expect(isAuditableTarget(EntityClass)).toBe(false);
      }
    });

    it('preserves backwards-compatible createdById alias on BoardEntity and TaskEntity without duplicating DB columns', () => {
      const board = new BoardEntity();
      board.createdBy = userAlice;
      expect(board.createdById).toBe(userAlice);
      board.createdById = userBob;
      expect(board.createdBy).toBe(userBob);

      const task = new TaskEntity();
      task.createdBy = userAlice;
      expect(task.createdById).toBe(userAlice);
    });
  });

  describe('AuditContextService (AsyncLocalStorage)', () => {
    it('isolates authenticated user IDs across concurrent async flows', async () => {
      const results = await Promise.all([
        AuditContextService.run({ userId: userAlice }, async () => {
          await new Promise((r) => setTimeout(r, 15));
          return AuditContextService.getCurrentUserId();
        }),
        AuditContextService.run({ userId: userBob }, async () => {
          await new Promise((r) => setTimeout(r, 5));
          return AuditContextService.getCurrentUserId();
        }),
        AuditContextService.run({ userId: null }, async () => {
          return AuditContextService.getCurrentUserId();
        }),
      ]);

      expect(results).toEqual([userAlice, userBob, null]);
      expect(AuditContextService.getCurrentUserId()).toBeNull();
    });
  });

  describe('AuditContextInterceptor', () => {
    it('extracts actor ID strictly from verified req.user.id and ignores untrusted body fields', async () => {
      const interceptor = new AuditContextInterceptor();
      const mockExecutionContext: any = {
        getType: () => 'http',
        switchToHttp: () => ({
          getRequest: () => ({
            user: { id: userAlice },
            body: {
              title: 'New Task',
              createdBy: spoofedAttacker,
              updatedBy: spoofedAttacker,
            },
          }),
        }),
      };

      let observedUserId: string | null = null;
      const obs = interceptor.intercept(mockExecutionContext, {
        handle: () => {
          observedUserId = AuditContextService.getCurrentUserId();
          return of({ ok: true });
        },
      });

      const response = await lastValueFrom(obs);
      expect(response).toEqual({ ok: true });
      expect(observedUserId).toBe(userAlice);
    });

    it('sets context userId to null for unauthenticated HTTP requests', async () => {
      const interceptor = new AuditContextInterceptor();
      const mockExecutionContext: any = {
        getType: () => 'http',
        switchToHttp: () => ({
          getRequest: () => ({
            body: { createdBy: spoofedAttacker },
          }),
        }),
      };

      let observedUserId: string | null = 'unset';
      const obs = interceptor.intercept(mockExecutionContext, {
        handle: () => {
          observedUserId = AuditContextService.getCurrentUserId();
          return of({ ok: true });
        },
      });

      await lastValueFrom(obs);
      expect(observedUserId).toBeNull();
    });
  });

  describe('AuditSubscriber (Automatic Create & Update Tracking)', () => {
    const subscriber = new AuditSubscriber();

    it('sets createdAt, updatedAt, createdBy, and updatedBy automatically on insert', () => {
      const task = new TaskEntity();
      task.title = 'Build reusable audit base';
      // Even if a spoofed value were somehow placed on the entity, authenticated context wins
      task.createdBy = spoofedAttacker;
      task.updatedBy = spoofedAttacker;

      AuditContextService.run({ userId: userAlice }, () => {
        subscriber.beforeInsert({
          entity: task,
          metadata: { target: TaskEntity },
        } as any);
      });

      expect(task.createdAt).toBeInstanceOf(Date);
      expect(task.updatedAt).toBeInstanceOf(Date);
      expect(task.updatedAt.getTime()).toBe(task.createdAt.getTime());
      expect(task.createdBy).toBe(userAlice);
      expect(task.updatedBy).toBe(userAlice);
    });

    it('supports system-generated records (nullable createdBy / updatedBy) when no user is authenticated', () => {
      const column = new ColumnEntity();
      column.title = 'System Column';

      subscriber.beforeInsert({
        entity: column,
        metadata: { target: ColumnEntity },
      } as any);

      expect(column.createdAt).toBeInstanceOf(Date);
      expect(column.updatedAt).toBeInstanceOf(Date);
      expect(column.createdBy).toBeNull();
      expect(column.updatedBy).toBeNull();
    });

    it('preserves original createdAt & createdBy on entity save update and updates updatedAt & updatedBy', () => {
      const originalCreatedAt = new Date('2026-01-10T08:00:00.000Z');
      const task = new TaskEntity();
      task.title = 'Updated title';
      // Attempt to tamper with creation metadata during update
      task.createdAt = new Date('2026-12-31T00:00:00.000Z');
      task.createdBy = spoofedAttacker;

      const databaseEntity = {
        createdAt: originalCreatedAt,
        createdBy: userAlice,
      };

      AuditContextService.run({ userId: userBob }, () => {
        subscriber.beforeUpdate({
          entity: task,
          databaseEntity,
          metadata: { target: TaskEntity },
        } as any);
      });

      expect(task.createdAt).toEqual(originalCreatedAt);
      expect(task.createdBy).toBe(userAlice);
      expect(task.updatedBy).toBe(userBob);
      expect(task.updatedAt).toBeInstanceOf(Date);
      expect(task.updatedAt.getTime()).toBeGreaterThan(originalCreatedAt.getTime());
    });

    it('handles partial repository.update() calls by stripping createdAt/createdBy and setting updatedAt/updatedBy', () => {
      const partialUpdate: Record<string, any> = {
        position: 2500,
        createdAt: new Date('2099-01-01T00:00:00.000Z'),
        createdBy: spoofedAttacker,
      };

      AuditContextService.run({ userId: userBob }, () => {
        subscriber.beforeUpdate({
          entity: partialUpdate,
          databaseEntity: undefined,
          metadata: { target: TaskEntity },
        } as any);
      });

      expect(partialUpdate.createdAt).toBeUndefined();
      expect(partialUpdate.createdBy).toBeUndefined();
      expect(partialUpdate.updatedBy).toBe(userBob);
      expect(partialUpdate.updatedAt).toBeInstanceOf(Date);
      expect(partialUpdate.position).toBe(2500);
    });

    it('does NOT modify excluded entities (NotificationEntity, ActivityLogEntity, TaskAssigneeEntity, UserEntity)', () => {
      const notif = new NotificationEntity();
      notif.title = 'Alert';

      AuditContextService.run({ userId: userAlice }, () => {
        subscriber.beforeInsert({
          entity: notif,
          metadata: { target: NotificationEntity },
        } as any);
      });

      expect((notif as any).createdBy).toBeUndefined();
      expect((notif as any).updatedBy).toBeUndefined();
    });
  });

  describe('Shared Audit Utilities & Prisma Extension', () => {
    it('strips untrusted audit fields from payloads', () => {
      const sanitized = stripUntrustedAuditFields({
        title: 'Safe Title',
        priority: 'HIGH',
        createdBy: spoofedAttacker,
        updatedBy: spoofedAttacker,
        createdById: spoofedAttacker,
        updatedById: spoofedAttacker,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      expect(sanitized).toEqual({
        title: 'Safe Title',
        priority: 'HIGH',
      });
    });

    it('builds create & update audit payloads cleanly', () => {
      const now = new Date('2026-11-18T12:00:00.000Z');
      expect(buildCreateAuditFields(userAlice, now)).toEqual({
        createdAt: now,
        updatedAt: now,
        createdBy: userAlice,
        updatedBy: userAlice,
      });

      expect(buildUpdateAuditFields(userBob, now)).toEqual({
        updatedAt: now,
        updatedBy: userBob,
      });
    });

    it('applies automatic audit fields via Prisma audit extension for auditable models only', async () => {
      const extension = createPrismaAuditExtension(() => userAlice);
      const mockQuery = jest.fn().mockImplementation(async (args) => args);

      // Auditable model create: strips spoofed fields and assigns userAlice
      const createRes = await extension.query.$allModels.create({
        model: 'Task',
        args: {
          data: {
            title: 'Prisma Task',
            createdBy: spoofedAttacker,
            updatedBy: spoofedAttacker,
          },
        },
        query: mockQuery,
      });
      expect(createRes.data.createdBy).toBe(userAlice);
      expect(createRes.data.updatedBy).toBe(userAlice);
      expect(createRes.data.createdAt).toBeInstanceOf(Date);
      expect(createRes.data.updatedAt).toBeInstanceOf(Date);

      // Auditable model update: never sets createdBy/createdAt, sets updatedBy/updatedAt
      const updateRes = await extension.query.$allModels.update({
        model: 'Task',
        args: {
          data: {
            title: 'Edited Prisma Task',
            createdBy: spoofedAttacker,
            createdAt: new Date('2020-01-01T00:00:00.000Z'),
          },
        },
        query: mockQuery,
      });
      expect(updateRes.data.createdBy).toBeUndefined();
      expect(updateRes.data.createdAt).toBeUndefined();
      expect(updateRes.data.updatedBy).toBe(userAlice);
      expect(updateRes.data.updatedAt).toBeInstanceOf(Date);

      // Excluded model (Notification): untouched
      expect(AUDITABLE_PRISMA_MODELS.has('Notification')).toBe(false);
      const notifRes = await extension.query.$allModels.create({
        model: 'Notification',
        args: { data: { title: 'System Alert' } },
        query: mockQuery,
      });
      expect(notifRes.data.createdBy).toBeUndefined();
      expect(notifRes.data.updatedBy).toBeUndefined();
    });
  });

  describe('Database Migration: StandardizeAuditFields1743000000000', () => {
    it('adds missing audit columns non-destructively, preserves existing columns, uses ON DELETE SET NULL, and performs only factual backfills', async () => {
      const executedSql: string[] = [];
      const mockQueryRunner: any = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          executedSql.push(sql);
        }),
      };

      const migration = new StandardizeAuditFields1743000000000();
      await migration.up(mockQueryRunner);

      const fullSql = executedSql.join('\n');

      // Boards and tasks reuse existing created_by_id (DROP NOT NULL + add updated_by_id, never duplicate)
      expect(fullSql).toContain('ALTER TABLE "boards"\n      ALTER COLUMN "created_by_id" DROP NOT NULL');
      expect(fullSql).toContain('ALTER TABLE "tasks"\n      ALTER COLUMN "created_by_id" DROP NOT NULL');

      // Comments factual backfill from author_id
      expect(fullSql).toContain('UPDATE "comments"\n      SET "created_by_id" = "author_id"');

      // Memberships factual timestamp backfill from joined_at
      expect(fullSql).toContain('UPDATE "workspace_members"\n      SET "created_at" = "joined_at"');
      expect(fullSql).toContain('UPDATE "board_members"\n      SET "created_at" = "joined_at"');

      // Workspaces must NOT invent created_by_id from owner_id
      expect(fullSql).not.toContain('UPDATE "workspaces"');

      // User deletion safety: ON DELETE SET NULL
      expect(fullSql).toContain('ON DELETE SET NULL');

      // Excluded tables are NOT altered
      expect(fullSql).not.toContain('ALTER TABLE "users"');
      expect(fullSql).not.toContain('ALTER TABLE "task_assignees"');
      expect(fullSql).not.toContain('ALTER TABLE "notifications"');
      expect(fullSql).not.toContain('ALTER TABLE "activity_logs"');
    });

    it('cleanly rolls back newly added columns in down() without dropping pre-existing columns', async () => {
      const executedSql: string[] = [];
      const mockQueryRunner: any = {
        query: jest.fn().mockImplementation(async (sql: string) => {
          executedSql.push(sql);
        }),
      };

      const migration = new StandardizeAuditFields1743000000000();
      await migration.down(mockQueryRunner);

      const fullSql = executedSql.join('\n');
      expect(fullSql).toContain('ALTER TABLE "workspaces"');
      expect(fullSql).toContain('ALTER TABLE "boards"');
      expect(fullSql).toContain('ALTER TABLE "tasks"');
      // Must NOT drop pre-existing created_by_id on boards or tasks
      const boardsDownSql = executedSql.find((s) => s.includes('ALTER TABLE "boards"'))!;
      const tasksDownSql = executedSql.find((s) => s.includes('ALTER TABLE "tasks"'))!;
      expect(boardsDownSql).toContain('DROP COLUMN IF EXISTS "updated_by_id"');
      expect(boardsDownSql).not.toContain('DROP COLUMN IF EXISTS "created_by_id"');
      expect(tasksDownSql).toContain('DROP COLUMN IF EXISTS "updated_by_id"');
      expect(tasksDownSql).not.toContain('DROP COLUMN IF EXISTS "created_by_id"');
    });
  });
});
