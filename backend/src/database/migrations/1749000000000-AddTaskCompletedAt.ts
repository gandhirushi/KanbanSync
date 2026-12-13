import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTaskCompletedAt1749000000000 implements MigrationInterface {
  name = 'AddTaskCompletedAt1749000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "tasks"
      ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP WITH TIME ZONE;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_board_completed_at"
      ON "tasks" ("board_id", "is_archived", "completed_at");
    `);

    // Backfill completed_at for tasks currently sitting in Done/Completed columns
    // using the latest TASK_MOVED activity log timestamp into a completed column,
    // falling back to task created_at (never updated_at) when originally created in Done.
    await queryRunner.query(`
      UPDATE "tasks" t
      SET "completed_at" = COALESCE(
        (
          SELECT MAX(al."created_at")
          FROM "activity_logs" al
          WHERE al."task_id" = t."id"
            AND al."action" = 'TASK_MOVED'
            AND (
              (al."metadata"->>'targetColumnId') = t."column_id"::text
              OR LOWER(COALESCE(al."metadata"->>'toColumn', '')) ~ '\\m(done|complete|completed|finished|closed|resolved|shipped)\\M'
            )
        ),
        t."created_at"
      )
      FROM "columns" c
      WHERE t."column_id" = c."id"
        AND t."completed_at" IS NULL
        AND LOWER(c."title") ~ '\\m(done|complete|completed|finished|closed|resolved|shipped)\\M';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tasks_board_completed_at";`);
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN IF EXISTS "completed_at";`);
  }
}
