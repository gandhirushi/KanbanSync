import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBoardViewPreferences1744000000000 implements MigrationInterface {
  name = 'AddBoardViewPreferences1744000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."board_view_preferences_view_type_enum" AS ENUM('KANBAN', 'LIST', 'TABLE');
      EXCEPTION
        WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "board_view_preferences" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "board_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "view_type" "public"."board_view_preferences_view_type_enum" NOT NULL DEFAULT 'KANBAN',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_board_view_preferences_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_board_view_preferences_board_user" UNIQUE ("board_id", "user_id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_board_view_preferences_board_id"
      ON "board_view_preferences" ("board_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_board_view_preferences_user_id"
      ON "board_view_preferences" ("user_id");
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_board_view_preferences_board_id'
        ) THEN
          ALTER TABLE "board_view_preferences"
          ADD CONSTRAINT "FK_board_view_preferences_board_id"
          FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_board_view_preferences_user_id'
        ) THEN
          ALTER TABLE "board_view_preferences"
          ADD CONSTRAINT "FK_board_view_preferences_user_id"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "board_view_preferences"
      DROP CONSTRAINT IF EXISTS "FK_board_view_preferences_user_id",
      DROP CONSTRAINT IF EXISTS "FK_board_view_preferences_board_id";
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_board_view_preferences_user_id";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_board_view_preferences_board_id";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "board_view_preferences";`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."board_view_preferences_view_type_enum";`);
  }
}
