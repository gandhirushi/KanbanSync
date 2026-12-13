import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAutomationsTables1754000000000
  implements MigrationInterface
{
  name = 'CreateAutomationsTables1754000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'automations_source_mode_enum') THEN
          CREATE TYPE "automations_source_mode_enum" AS ENUM ('NATURAL_LANGUAGE', 'SCRIPT_ASSISTED');
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'automations_action_type_enum') THEN
          CREATE TYPE "automations_action_type_enum" AS ENUM ('SEND_PROJECT_REPORT', 'SEND_TASK_DIGEST');
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "automations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "workspace_id" uuid NOT NULL,
        "board_id" uuid,
        "conversation_id" uuid,
        "name" character varying(120) NOT NULL,
        "description" text,
        "source_mode" "automations_source_mode_enum" NOT NULL DEFAULT 'NATURAL_LANGUAGE',
        "action_type" "automations_action_type_enum" NOT NULL DEFAULT 'SEND_PROJECT_REPORT',
        "action_config" jsonb NOT NULL,
        "trigger_type" character varying(24) NOT NULL DEFAULT 'SCHEDULED',
        "frequency" character varying(24) NOT NULL,
        "execution_time" character varying(5) NOT NULL,
        "timezone" character varying(64) NOT NULL DEFAULT 'UTC',
        "day_of_week" smallint,
        "day_of_month" smallint,
        "custom_days_of_week" jsonb,
        "custom_interval_days" smallint,
        "start_date" character varying(10),
        "end_date" character varying(10),
        "recipients" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "cc_emails" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "is_enabled" boolean NOT NULL DEFAULT true,
        "next_run_at" TIMESTAMP WITH TIME ZONE,
        "last_run_at" TIMESTAMP WITH TIME ZONE,
        "last_status" character varying(32),
        "last_error" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_automations_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_user_id"
      ON "automations" ("user_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_workspace_id"
      ON "automations" ("workspace_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_board_id"
      ON "automations" ("board_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_user_created"
      ON "automations" ("user_id", "created_at");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automations_enabled_next_run"
      ON "automations" ("is_enabled", "next_run_at");
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_automations_user_id'
        ) THEN
          ALTER TABLE "automations"
          ADD CONSTRAINT "FK_automations_user_id"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_automations_workspace_id'
        ) THEN
          ALTER TABLE "automations"
          ADD CONSTRAINT "FK_automations_workspace_id"
          FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_automations_board_id'
        ) THEN
          ALTER TABLE "automations"
          ADD CONSTRAINT "FK_automations_board_id"
          FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_automations_conversation_id'
        ) THEN
          ALTER TABLE "automations"
          ADD CONSTRAINT "FK_automations_conversation_id"
          FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "automation_executions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "automation_id" uuid NOT NULL,
        "trigger_source" character varying(24) NOT NULL,
        "status" character varying(32) NOT NULL,
        "scheduled_for" TIMESTAMP WITH TIME ZONE,
        "started_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "finished_at" TIMESTAMP WITH TIME ZONE,
        "recipient_count" integer NOT NULL DEFAULT 0,
        "result_summary" jsonb,
        "error_message" text,
        "attempt" integer NOT NULL DEFAULT 1,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_automation_executions_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automation_executions_automation_id"
      ON "automation_executions" ("automation_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_automation_executions_automation_created"
      ON "automation_executions" ("automation_id", "created_at" DESC);
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_automation_executions_unique_slot"
      ON "automation_executions" ("automation_id", "scheduled_for")
      WHERE "scheduled_for" IS NOT NULL;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_automation_executions_automation_id'
        ) THEN
          ALTER TABLE "automation_executions"
          ADD CONSTRAINT "FK_automation_executions_automation_id"
          FOREIGN KEY ("automation_id") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_executions";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automations";`);
    await queryRunner.query(`DROP TYPE IF EXISTS "automations_action_type_enum";`);
    await queryRunner.query(`DROP TYPE IF EXISTS "automations_source_mode_enum";`);
  }
}
