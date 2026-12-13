import { MigrationInterface, QueryRunner } from 'typeorm';

export class StoreOnlyUserPromptsInAiMessages1755000000000
  implements MigrationInterface
{
  name = 'StoreOnlyUserPromptsInAiMessages1755000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Delete any stored assistant/tool rows if role column exists, leaving only user prompts
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'ai_messages'
            AND column_name = 'role'
        ) THEN
          DELETE FROM "ai_messages" WHERE "role"::text <> 'user';
        END IF;
      END $$;
    `);

    // 2. Sync conversation message_count with remaining stored user prompts
    await queryRunner.query(`
      UPDATE "ai_conversations" c
      SET "message_count" = COALESCE(
        (SELECT COUNT(*)::int FROM "ai_messages" m WHERE m."conversation_id" = c."id"),
        0
      );
    `);

    // 3. Drop any FK on ai_tool_executions(message_id) regardless of constraint naming, then drop message_id
    await queryRunner.query(`
      DO $$ DECLARE r RECORD;
      BEGIN
        FOR r IN (
          SELECT tc.constraint_name
          FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name
           AND tc.table_schema = kcu.table_schema
          WHERE tc.table_schema = 'public'
            AND tc.table_name = 'ai_tool_executions'
            AND tc.constraint_type = 'FOREIGN KEY'
            AND kcu.column_name = 'message_id'
        ) LOOP
          EXECUTE 'ALTER TABLE "ai_tool_executions" DROP CONSTRAINT IF EXISTS ' || quote_ident(r.constraint_name);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(`
      ALTER TABLE "ai_tool_executions" DROP COLUMN IF EXISTS "message_id";
    `);

    // 4. Drop columns and enum created for AI/tool responses from ai_messages
    await queryRunner.query(`
      ALTER TABLE "ai_messages"
        DROP COLUMN IF EXISTS "tool_calls",
        DROP COLUMN IF EXISTS "tool_call_id",
        DROP COLUMN IF EXISTS "citations",
        DROP COLUMN IF EXISTS "metadata",
        DROP COLUMN IF EXISTS "role";
    `);
    await queryRunner.query(`
      DROP TYPE IF EXISTS "ai_messages_role_enum";
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ai_messages_role_enum') THEN
          CREATE TYPE "ai_messages_role_enum" AS ENUM ('user', 'assistant', 'tool');
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      ALTER TABLE "ai_messages"
        ADD COLUMN IF NOT EXISTS "role" "ai_messages_role_enum" NOT NULL DEFAULT 'user',
        ADD COLUMN IF NOT EXISTS "tool_calls" jsonb,
        ADD COLUMN IF NOT EXISTS "tool_call_id" character varying(120),
        ADD COLUMN IF NOT EXISTS "citations" jsonb,
        ADD COLUMN IF NOT EXISTS "metadata" jsonb;
    `);

    await queryRunner.query(`
      ALTER TABLE "ai_messages"
        ALTER COLUMN "role" DROP DEFAULT;
    `);

    await queryRunner.query(`
      ALTER TABLE "ai_tool_executions"
        ADD COLUMN IF NOT EXISTS "message_id" uuid;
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
  }
}
