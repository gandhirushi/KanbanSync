import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReportSnapshots1748000000000 implements MigrationInterface {
  name = 'AddReportSnapshots1748000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."report_snapshots_period_type_enum" AS ENUM('DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM');
      EXCEPTION
        WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "report_snapshots" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspace_id" uuid NOT NULL,
        "period_type" "public"."report_snapshots_period_type_enum" NOT NULL,
        "period_key" character varying(64) NOT NULL,
        "start_date" TIMESTAMP WITH TIME ZONE NOT NULL,
        "end_date" TIMESTAMP WITH TIME ZONE NOT NULL,
        "data" jsonb NOT NULL,
        "is_automated" boolean NOT NULL DEFAULT false,
        "created_by_id" uuid,
        "updated_by_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_report_snapshots_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_report_snapshots_workspace_period"
      ON "report_snapshots" ("workspace_id", "period_type", "period_key");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_snapshots_workspace_created"
      ON "report_snapshots" ("workspace_id", "created_at");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_board_created"
      ON "tasks" ("board_id", "is_archived", "created_at");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_board_due_date"
      ON "tasks" ("board_id", "is_archived", "due_date");
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_report_snapshots_workspace_id'
        ) THEN
          ALTER TABLE "report_snapshots"
          ADD CONSTRAINT "FK_report_snapshots_workspace_id"
          FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "report_snapshots"
      DROP CONSTRAINT IF EXISTS "FK_report_snapshots_workspace_id";
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tasks_board_due_date";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tasks_board_created";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_report_snapshots_workspace_created";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_report_snapshots_workspace_period";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "report_snapshots";`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."report_snapshots_period_type_enum";`);
  }
}
