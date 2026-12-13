import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropAiMessagesTable1756000000000 implements MigrationInterface {
  name = 'DropAiMessagesTable1756000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE IF EXISTS "ai_messages"
      DROP CONSTRAINT IF EXISTS "FK_ai_messages_conversation_id";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_ai_messages_conversation_created";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_ai_messages_conversation_id";
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_messages" CASCADE;`);
    await queryRunner.query(`DROP TYPE IF EXISTS "ai_messages_role_enum";`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ai_messages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "conversation_id" uuid NOT NULL,
        "content" text NOT NULL DEFAULT '',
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
  }
}
