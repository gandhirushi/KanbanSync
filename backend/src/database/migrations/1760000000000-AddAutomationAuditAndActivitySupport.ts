import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAutomationAuditAndActivitySupport1760000000000
  implements MigrationInterface
{
  name = 'AddAutomationAuditAndActivitySupport1760000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add standardized audit columns (created_by_id, updated_by_id) to automations
    await queryRunner.query(`
      ALTER TABLE "automations"
      ADD COLUMN IF NOT EXISTS "created_by_id" uuid,
      ADD COLUMN IF NOT EXISTS "updated_by_id" uuid;
    `);

    // 2. Preserve existing records: backfill created_by_id from existing creator column user_id
    await queryRunner.query(`
      UPDATE "automations"
      SET "created_by_id" = "user_id"
      WHERE "created_by_id" IS NULL AND "user_id" IS NOT NULL;
    `);

    // 3. Safeguard any legacy automations missing workspace_id without deleting data
    await queryRunner.query(`
      UPDATE "automations" a
      SET "workspace_id" = (
        SELECT wm."workspace_id"
        FROM "workspace_members" wm
        WHERE wm."user_id" = a."user_id"
        ORDER BY
          CASE WHEN wm."role" = 'OWNER' THEN 0 ELSE 1 END,
          wm."joined_at" ASC
        LIMIT 1
      )
      WHERE a."workspace_id" IS NULL
        AND EXISTS (
          SELECT 1 FROM "workspace_members" wm WHERE wm."user_id" = a."user_id"
        );
    `);

    // 4. Add indexes for workspace-level queries and audit FKs
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_workspace_created"
      ON "automations" ("workspace_id", "created_at");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_created_by_id"
      ON "automations" ("created_by_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_updated_by_id"
      ON "automations" ("updated_by_id");
    `);

    // 5. Add ON DELETE SET NULL foreign keys for audit user references
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE table_schema = 'public'
            AND table_name = 'automations'
            AND constraint_name = 'FK_automations_created_by_id'
        ) THEN
          ALTER TABLE "automations"
          ADD CONSTRAINT "FK_automations_created_by_id"
          FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
          ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE table_schema = 'public'
            AND table_name = 'automations'
            AND constraint_name = 'FK_automations_updated_by_id'
        ) THEN
          ALTER TABLE "automations"
          ADD CONSTRAINT "FK_automations_updated_by_id"
          FOREIGN KEY ("updated_by_id") REFERENCES "users"("id")
          ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    // 6. Add automation activity actions to activity_logs enum type safely
    await queryRunner.query(`
      DO $$
      DECLARE
        enum_type_name text;
      BEGIN
        SELECT c.udt_name INTO enum_type_name
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = 'activity_logs'
          AND c.column_name = 'action'
        LIMIT 1;

        IF enum_type_name IS NOT NULL AND EXISTS (
          SELECT 1 FROM pg_type WHERE typname = enum_type_name
        ) THEN
          EXECUTE format('ALTER TYPE %I ADD VALUE IF NOT EXISTS %L', enum_type_name, 'AUTOMATION_CREATED');
          EXECUTE format('ALTER TYPE %I ADD VALUE IF NOT EXISTS %L', enum_type_name, 'AUTOMATION_UPDATED');
          EXECUTE format('ALTER TYPE %I ADD VALUE IF NOT EXISTS %L', enum_type_name, 'AUTOMATION_PAUSED');
          EXECUTE format('ALTER TYPE %I ADD VALUE IF NOT EXISTS %L', enum_type_name, 'AUTOMATION_RESUMED');
          EXECUTE format('ALTER TYPE %I ADD VALUE IF NOT EXISTS %L', enum_type_name, 'AUTOMATION_DELETED');
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "automations"
      DROP CONSTRAINT IF EXISTS "FK_automations_updated_by_id",
      DROP CONSTRAINT IF EXISTS "FK_automations_created_by_id";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_automations_updated_by_id";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_automations_created_by_id";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_automations_workspace_created";
    `);

    await queryRunner.query(`
      ALTER TABLE "automations"
      DROP COLUMN IF EXISTS "updated_by_id",
      DROP COLUMN IF EXISTS "created_by_id";
    `);
  }
}
