import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDueDateNotificationSupport1742000000000
  implements MigrationInterface
{
  name = 'AddDueDateNotificationSupport1742000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add TASK_DUE_TODAY value to existing notifications_type_enum if present
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM pg_type
          WHERE typname = 'notifications_type_enum'
        ) THEN
          ALTER TYPE "public"."notifications_type_enum"
          ADD VALUE IF NOT EXISTS 'TASK_DUE_TODAY';
        END IF;
      END $$;
    `);

    // 2. Add structured JSONB metadata column and deduplication key column to notifications
    await queryRunner.query(`
      ALTER TABLE "notifications"
      ADD COLUMN IF NOT EXISTS "metadata" jsonb,
      ADD COLUMN IF NOT EXISTS "dedupe_key" varchar(255);
    `);

    // 3. Enforce duplicate prevention per (user, notification type, dedupe_key)
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_notifications_user_type_dedupe_key"
      ON "notifications" ("user_id", "type", "dedupe_key")
      WHERE "dedupe_key" IS NOT NULL;
    `);

    // 4. Add partial index on active task due dates for fast scheduled queries
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_due_date_active"
      ON "tasks" ("due_date")
      WHERE "due_date" IS NOT NULL AND "is_archived" = false;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_tasks_due_date_active";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "UQ_notifications_user_type_dedupe_key";
    `);

    await queryRunner.query(`
      ALTER TABLE "notifications"
      DROP COLUMN IF EXISTS "dedupe_key",
      DROP COLUMN IF EXISTS "metadata";
    `);
  }
}
