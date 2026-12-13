import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAiAssistantTables1753000000000
  implements MigrationInterface
{
  name = 'CreateAiAssistantTables1753000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ai_messages_role_enum') THEN
          CREATE TYPE "ai_messages_role_enum" AS ENUM ('user', 'assistant', 'tool');
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ai_tool_executions_status_enum') THEN
          CREATE TYPE "ai_tool_executions_status_enum" AS ENUM (
            'PENDING_CONFIRMATION',
            'CONFIRMED',
            'REJECTED',
            'EXECUTED',
            'FAILED',
            'EXPIRED'
          );
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ai_conversations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "workspace_id" uuid,
        "title" character varying(160) NOT NULL DEFAULT 'New Conversation',
        "message_count" integer NOT NULL DEFAULT 0,
        "last_message_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "is_archived" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_conversations_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_conversations_user_id"
      ON "ai_conversations" ("user_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_conversations_workspace_id"
      ON "ai_conversations" ("workspace_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_conversations_user_archived_last_msg"
      ON "ai_conversations" ("user_id", "is_archived", "last_message_at" DESC);
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_conversations_workspace_user"
      ON "ai_conversations" ("workspace_id", "user_id");
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_ai_conversations_user_id'
        ) THEN
          ALTER TABLE "ai_conversations"
          ADD CONSTRAINT "FK_ai_conversations_user_id"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_ai_conversations_workspace_id'
        ) THEN
          ALTER TABLE "ai_conversations"
          ADD CONSTRAINT "FK_ai_conversations_workspace_id"
          FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ai_messages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "conversation_id" uuid NOT NULL,
        "role" "ai_messages_role_enum" NOT NULL,
        "content" text NOT NULL DEFAULT '',
        "tool_calls" jsonb,
        "tool_call_id" character varying(120),
        "citations" jsonb,
        "metadata" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_messages_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_messages_conversation_id"
      ON "ai_messages" ("conversation_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_messages_conversation_created"
      ON "ai_messages" ("conversation_id", "created_at" ASC);
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_ai_messages_conversation_id'
        ) THEN
          ALTER TABLE "ai_messages"
          ADD CONSTRAINT "FK_ai_messages_conversation_id"
          FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ai_tool_executions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "conversation_id" uuid NOT NULL,
        "message_id" uuid,
        "user_id" uuid NOT NULL,
        "workspace_id" uuid,
        "tool_name" character varying(80) NOT NULL,
        "arguments_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "status" "ai_tool_executions_status_enum" NOT NULL DEFAULT 'EXECUTED',
        "result_summary" jsonb,
        "error_message" text,
        "duration_ms" integer,
        "expires_at" TIMESTAMP WITH TIME ZONE,
        "confirmed_at" TIMESTAMP WITH TIME ZONE,
        "executed_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_tool_executions_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_tool_executions_conversation_id"
      ON "ai_tool_executions" ("conversation_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_tool_executions_user_id"
      ON "ai_tool_executions" ("user_id");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_tool_executions_conversation_created"
      ON "ai_tool_executions" ("conversation_id", "created_at" DESC);
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_tool_executions_user_status"
      ON "ai_tool_executions" ("user_id", "status");
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_ai_tool_executions_workspace_created"
      ON "ai_tool_executions" ("workspace_id", "created_at" DESC);
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_ai_tool_executions_conversation_id'
        ) THEN
          ALTER TABLE "ai_tool_executions"
          ADD CONSTRAINT "FK_ai_tool_executions_conversation_id"
          FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_ai_tool_executions_message_id'
        ) THEN
          ALTER TABLE "ai_tool_executions"
          ADD CONSTRAINT "FK_ai_tool_executions_message_id"
          FOREIGN KEY ("message_id") REFERENCES "ai_messages"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_ai_tool_executions_user_id'
        ) THEN
          ALTER TABLE "ai_tool_executions"
          ADD CONSTRAINT "FK_ai_tool_executions_user_id"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_ai_tool_executions_workspace_id'
        ) THEN
          ALTER TABLE "ai_tool_executions"
          ADD CONSTRAINT "FK_ai_tool_executions_workspace_id"
          FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_tool_executions";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_messages";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_conversations";`);
    await queryRunner.query(`DROP TYPE IF EXISTS "ai_tool_executions_status_enum";`);
    await queryRunner.query(`DROP TYPE IF EXISTS "ai_messages_role_enum";`);
  }
}
