import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateReportSnapshots1751000000000 implements MigrationInterface {
  name = 'CreateReportSnapshots1751000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "report_snapshots" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspace_id" uuid NOT NULL,
        "board_id" uuid,
        "name" character varying(150),
        "data" jsonb NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_report_snapshots_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_snapshots_workspace_id"
      ON "report_snapshots" ("workspace_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_snapshots_board_id"
      ON "report_snapshots" ("board_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_report_snapshots_workspace_created"
      ON "report_snapshots" ("workspace_id", "created_at");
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

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_report_snapshots_board_id'
        ) THEN
          ALTER TABLE "report_snapshots"
          ADD CONSTRAINT "FK_report_snapshots_board_id"
          FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE IF EXISTS "report_snapshots"
      DROP CONSTRAINT IF EXISTS "FK_report_snapshots_board_id";
    `);
    await queryRunner.query(`
      ALTER TABLE IF EXISTS "report_snapshots"
      DROP CONSTRAINT IF EXISTS "FK_report_snapshots_workspace_id";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_report_snapshots_workspace_created";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_report_snapshots_board_id";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_report_snapshots_workspace_id";
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "report_snapshots";`);
  }
}
