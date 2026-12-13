import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLocalCodebaseAnalysis1758000000000
  implements MigrationInterface
{
  name = 'AddLocalCodebaseAnalysis1758000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      ADD COLUMN IF NOT EXISTS "repository_config" jsonb NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "codebase_snapshots" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspace_id" uuid NOT NULL,
        "root_path_hash" character varying(64) NOT NULL,
        "trigger_source" character varying(24) NOT NULL DEFAULT 'summary',
        "tree_hash" character varying(64) NOT NULL,
        "file_count" integer NOT NULL DEFAULT 0,
        "total_bytes" bigint NOT NULL DEFAULT 0,
        "meta" jsonb NULL,
        "captured_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_codebase_snapshots_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_codebase_snapshots_workspace" FOREIGN KEY ("workspace_id")
          REFERENCES "workspaces"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_codebase_snapshots_ws_captured"
      ON "codebase_snapshots" ("workspace_id", "captured_at" DESC);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_codebase_snapshots_ws_root_captured"
      ON "codebase_snapshots" ("workspace_id", "root_path_hash", "captured_at" DESC);
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "codebase_snapshot_files" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "snapshot_id" uuid NOT NULL,
        "relative_path" character varying(600) NOT NULL,
        "sha256" character varying(64) NOT NULL,
        "size_bytes" integer NOT NULL DEFAULT 0,
        "mtime_ms" bigint NOT NULL DEFAULT 0,
        "is_text" boolean NOT NULL DEFAULT true,
        "compressed_content" text NULL,
        CONSTRAINT "PK_codebase_snapshot_files_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_codebase_snapshot_files_snapshot" FOREIGN KEY ("snapshot_id")
          REFERENCES "codebase_snapshots"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_codebase_snapshot_files_snap_path"
      ON "codebase_snapshot_files" ("snapshot_id", "relative_path");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_codebase_snapshot_files_snap_sha"
      ON "codebase_snapshot_files" ("snapshot_id", "sha256");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_codebase_snapshot_files_snap_sha";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_codebase_snapshot_files_snap_path";
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "codebase_snapshot_files";`);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_codebase_snapshots_ws_root_captured";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_codebase_snapshots_ws_captured";
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "codebase_snapshots";`);
    await queryRunner.query(`
      ALTER TABLE "workspaces"
      DROP COLUMN IF EXISTS "repository_config";
    `);
  }
}
