import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnterprisePerformanceIndexes1746000000000 implements MigrationInterface {
  name = 'EnterprisePerformanceIndexes1746000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Composite index for board queries filtered by workspace and archive status
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_boards_workspace_active"
      ON "boards" ("workspace_id", "is_archived");
    `);

    // 2. Composite index for column queries ordered by position
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_columns_board_active_pos"
      ON "columns" ("board_id", "is_archived", "position");
    `);

    // 3. Composite indexes for task queries in boards and columns
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_board_active_pos"
      ON "tasks" ("board_id", "is_archived", "position");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_column_active_pos"
      ON "tasks" ("column_id", "is_archived", "position");
    `);

    // 4. Sorted index for user notifications (accelerates user notification queries)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_notifications_user_created"
      ON "notifications" ("user_id", "created_at" DESC);
    `);

    // 5. Sorted index for workspace activity logs
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_activity_logs_workspace_created"
      ON "activity_logs" ("workspace_id", "created_at" DESC);
    `);

    // 6. GIN index on comment mentions for fast JSONB array containment queries
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_mentioned_users_gin"
      ON "comments" USING gin ("mentioned_user_ids");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_comments_mentioned_users_gin";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_activity_logs_workspace_created";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_notifications_user_created";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_tasks_column_active_pos";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_tasks_board_active_pos";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_columns_board_active_pos";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_boards_workspace_active";
    `);
  }
}
