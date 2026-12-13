import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTaskAssigneeUserIndex1745000000000 implements MigrationInterface {
  name = 'AddTaskAssigneeUserIndex1745000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_task_assignees_user_id"
      ON "task_assignees" ("user_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "public"."IDX_task_assignees_user_id";
    `);
  }
}
