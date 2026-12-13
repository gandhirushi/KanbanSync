import { MigrationInterface, QueryRunner } from 'typeorm';

export class StandardizeAuditFields1743000000000 implements MigrationInterface {
  name = 'StandardizeAuditFields1743000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Helper SQL pattern: safely replace any existing FK on a column with ON DELETE SET NULL
    const ensureSetNullFk = async (
      table: string,
      column: string,
      constraintName: string,
    ) => {
      await queryRunner.query(`
        DO $$
        DECLARE
          existing_fk text;
        BEGIN
          FOR existing_fk IN
            SELECT tc.constraint_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name
             AND tc.table_schema = kcu.table_schema
            WHERE tc.table_schema = 'public'
              AND tc.table_name = '${table}'
              AND tc.constraint_type = 'FOREIGN KEY'
              AND kcu.column_name = '${column}'
              AND tc.constraint_name <> '${constraintName}'
          LOOP
            EXECUTE format('ALTER TABLE "public"."${table}" DROP CONSTRAINT %I', existing_fk);
          END LOOP;

          IF NOT EXISTS (
            SELECT 1
            FROM information_schema.table_constraints
            WHERE table_schema = 'public'
              AND table_name = '${table}'
              AND constraint_name = '${constraintName}'
          ) THEN
            ALTER TABLE "${table}"
            ADD CONSTRAINT "${constraintName}"
            FOREIGN KEY ("${column}") REFERENCES "users"("id")
            ON DELETE SET NULL ON UPDATE NO ACTION;
          END IF;
        END $$;
      `);
    };

    // 1. workspaces: already has created_at, updated_at -> add nullable created_by_id & updated_by_id
    //    Historical rows remain NULL because workspace ownership transfers mean owner_id != guaranteed creator.
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      ADD COLUMN IF NOT EXISTS "created_by_id" uuid,
      ADD COLUMN IF NOT EXISTS "updated_by_id" uuid;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspaces_created_by_id" ON "workspaces" ("created_by_id");
      CREATE INDEX IF NOT EXISTS "IDX_workspaces_updated_by_id" ON "workspaces" ("updated_by_id");
    `);
    await ensureSetNullFk('workspaces', 'created_by_id', 'FK_workspaces_created_by_id');
    await ensureSetNullFk('workspaces', 'updated_by_id', 'FK_workspaces_updated_by_id');

    // 2. boards: already has created_at, updated_at, created_by_id (do NOT duplicate!)
    //    Make created_by_id nullable with ON DELETE SET NULL and add nullable updated_by_id.
    await queryRunner.query(`
      ALTER TABLE "boards"
      ALTER COLUMN "created_by_id" DROP NOT NULL,
      ADD COLUMN IF NOT EXISTS "updated_by_id" uuid;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_boards_created_by_id" ON "boards" ("created_by_id");
      CREATE INDEX IF NOT EXISTS "IDX_boards_updated_by_id" ON "boards" ("updated_by_id");
    `);
    await ensureSetNullFk('boards', 'created_by_id', 'FK_boards_created_by_id');
    await ensureSetNullFk('boards', 'updated_by_id', 'FK_boards_updated_by_id');

    // 3. columns: already has created_at, updated_at -> add nullable created_by_id & updated_by_id
    await queryRunner.query(`
      ALTER TABLE "columns"
      ADD COLUMN IF NOT EXISTS "created_by_id" uuid,
      ADD COLUMN IF NOT EXISTS "updated_by_id" uuid;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_columns_created_by_id" ON "columns" ("created_by_id");
      CREATE INDEX IF NOT EXISTS "IDX_columns_updated_by_id" ON "columns" ("updated_by_id");
    `);
    await ensureSetNullFk('columns', 'created_by_id', 'FK_columns_created_by_id');
    await ensureSetNullFk('columns', 'updated_by_id', 'FK_columns_updated_by_id');

    // 4. tasks: already has created_at, updated_at, created_by_id (do NOT duplicate!)
    //    Make created_by_id nullable with ON DELETE SET NULL and add nullable updated_by_id.
    await queryRunner.query(`
      ALTER TABLE "tasks"
      ALTER COLUMN "created_by_id" DROP NOT NULL,
      ADD COLUMN IF NOT EXISTS "updated_by_id" uuid;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_created_by_id" ON "tasks" ("created_by_id");
      CREATE INDEX IF NOT EXISTS "IDX_tasks_updated_by_id" ON "tasks" ("updated_by_id");
    `);
    await ensureSetNullFk('tasks', 'created_by_id', 'FK_tasks_created_by_id');
    await ensureSetNullFk('tasks', 'updated_by_id', 'FK_tasks_updated_by_id');

    // 5. comments: already has created_at, updated_at, author_id -> add created_by_id & updated_by_id
    //    Factual backfill: created_by_id = author_id (always the true comment creator).
    await queryRunner.query(`
      ALTER TABLE "comments"
      ADD COLUMN IF NOT EXISTS "created_by_id" uuid,
      ADD COLUMN IF NOT EXISTS "updated_by_id" uuid;
    `);
    await queryRunner.query(`
      UPDATE "comments"
      SET "created_by_id" = "author_id"
      WHERE "created_by_id" IS NULL;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_created_by_id" ON "comments" ("created_by_id");
      CREATE INDEX IF NOT EXISTS "IDX_comments_updated_by_id" ON "comments" ("updated_by_id");
    `);
    await ensureSetNullFk('comments', 'created_by_id', 'FK_comments_created_by_id');
    await ensureSetNullFk('comments', 'updated_by_id', 'FK_comments_updated_by_id');

    // 6. workspace_members: missing all 4 audit fields -> add created_at, updated_at, created_by_id, updated_by_id
    //    Factual backfill: created_at & updated_at from existing joined_at timestamp.
    await queryRunner.query(`
      ALTER TABLE "workspace_members"
      ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS "created_by_id" uuid,
      ADD COLUMN IF NOT EXISTS "updated_by_id" uuid;
    `);
    await queryRunner.query(`
      UPDATE "workspace_members"
      SET "created_at" = "joined_at",
          "updated_at" = "joined_at"
      WHERE "joined_at" IS NOT NULL;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspace_members_created_by_id" ON "workspace_members" ("created_by_id");
      CREATE INDEX IF NOT EXISTS "IDX_workspace_members_updated_by_id" ON "workspace_members" ("updated_by_id");
    `);
    await ensureSetNullFk(
      'workspace_members',
      'created_by_id',
      'FK_workspace_members_created_by_id',
    );
    await ensureSetNullFk(
      'workspace_members',
      'updated_by_id',
      'FK_workspace_members_updated_by_id',
    );

    // 7. board_members: missing all 4 audit fields -> add created_at, updated_at, created_by_id, updated_by_id
    //    Factual backfill: created_at & updated_at from existing joined_at timestamp.
    await queryRunner.query(`
      ALTER TABLE "board_members"
      ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      ADD COLUMN IF NOT EXISTS "created_by_id" uuid,
      ADD COLUMN IF NOT EXISTS "updated_by_id" uuid;
    `);
    await queryRunner.query(`
      UPDATE "board_members"
      SET "created_at" = "joined_at",
          "updated_at" = "joined_at"
      WHERE "joined_at" IS NOT NULL;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_board_members_created_by_id" ON "board_members" ("created_by_id");
      CREATE INDEX IF NOT EXISTS "IDX_board_members_updated_by_id" ON "board_members" ("updated_by_id");
    `);
    await ensureSetNullFk(
      'board_members',
      'created_by_id',
      'FK_board_members_created_by_id',
    );
    await ensureSetNullFk(
      'board_members',
      'updated_by_id',
      'FK_board_members_updated_by_id',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Only drop columns/indexes/constraints newly introduced by this migration.
    // Pre-existing boards.created_by_id and tasks.created_by_id are preserved.

    await queryRunner.query(`
      ALTER TABLE "board_members"
      DROP CONSTRAINT IF EXISTS "FK_board_members_updated_by_id",
      DROP CONSTRAINT IF EXISTS "FK_board_members_created_by_id",
      DROP COLUMN IF EXISTS "updated_by_id",
      DROP COLUMN IF EXISTS "created_by_id",
      DROP COLUMN IF EXISTS "updated_at",
      DROP COLUMN IF EXISTS "created_at";
    `);

    await queryRunner.query(`
      ALTER TABLE "workspace_members"
      DROP CONSTRAINT IF EXISTS "FK_workspace_members_updated_by_id",
      DROP CONSTRAINT IF EXISTS "FK_workspace_members_created_by_id",
      DROP COLUMN IF EXISTS "updated_by_id",
      DROP COLUMN IF EXISTS "created_by_id",
      DROP COLUMN IF EXISTS "updated_at",
      DROP COLUMN IF EXISTS "created_at";
    `);

    await queryRunner.query(`
      ALTER TABLE "comments"
      DROP CONSTRAINT IF EXISTS "FK_comments_updated_by_id",
      DROP CONSTRAINT IF EXISTS "FK_comments_created_by_id",
      DROP COLUMN IF EXISTS "updated_by_id",
      DROP COLUMN IF EXISTS "created_by_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "tasks"
      DROP CONSTRAINT IF EXISTS "FK_tasks_updated_by_id",
      DROP COLUMN IF EXISTS "updated_by_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "columns"
      DROP CONSTRAINT IF EXISTS "FK_columns_updated_by_id",
      DROP CONSTRAINT IF EXISTS "FK_columns_created_by_id",
      DROP COLUMN IF EXISTS "updated_by_id",
      DROP COLUMN IF EXISTS "created_by_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "boards"
      DROP CONSTRAINT IF EXISTS "FK_boards_updated_by_id",
      DROP COLUMN IF EXISTS "updated_by_id";
    `);

    await queryRunner.query(`
      ALTER TABLE "workspaces"
      DROP CONSTRAINT IF EXISTS "FK_workspaces_updated_by_id",
      DROP CONSTRAINT IF EXISTS "FK_workspaces_created_by_id",
      DROP COLUMN IF EXISTS "updated_by_id",
      DROP COLUMN IF EXISTS "created_by_id";
    `);
  }
}
