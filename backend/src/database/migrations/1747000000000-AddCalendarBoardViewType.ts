import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCalendarBoardViewType1747000000000 implements MigrationInterface {
  name = 'AddCalendarBoardViewType1747000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add CALENDAR to existing board_view_preferences_view_type_enum if present
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM pg_type
          WHERE typname = 'board_view_preferences_view_type_enum'
        ) THEN
          ALTER TYPE "public"."board_view_preferences_view_type_enum"
          ADD VALUE IF NOT EXISTS 'CALENDAR';
        END IF;
      END $$;
    `);

    // 2. Add composite index on tasks (board_id, due_date) for active tasks
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_board_due_date_active"
      ON "tasks" ("board_id", "due_date")
      WHERE "is_archived" = false AND "due_date" IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_tasks_board_due_date_active";
    `);
  }
}
