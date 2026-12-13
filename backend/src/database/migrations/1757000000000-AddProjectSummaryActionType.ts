import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProjectSummaryActionType1757000000000
  implements MigrationInterface
{
  name = 'AddProjectSummaryActionType1757000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM pg_type
          WHERE typname = 'automations_action_type_enum'
        ) THEN
          ALTER TYPE "public"."automations_action_type_enum"
          ADD VALUE IF NOT EXISTS 'PROJECT_SUMMARY';
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_action_ws_created"
      ON "automations" ("action_type", "workspace_id", "created_at" DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_automations_action_ws_created";
    `);
  }
}
