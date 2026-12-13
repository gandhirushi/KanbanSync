import { MigrationInterface, QueryRunner } from 'typeorm';

export class OptimizeCommentMentionsToJsonb1740000000000
  implements MigrationInterface
{
  name = 'OptimizeCommentMentionsToJsonb1740000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Add JSONB column on comments to store only mentioned user IDs
    await queryRunner.query(`
      ALTER TABLE "comments"
      ADD COLUMN IF NOT EXISTS "mentioned_user_ids" jsonb NOT NULL DEFAULT '[]'::jsonb;
    `);

    // 2. Safely migrate all existing mention records from comment_mentions before dropping it
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_name = 'comment_mentions'
        ) THEN
          UPDATE "comments" c
          SET "mentioned_user_ids" = sub.user_ids
          FROM (
            SELECT
              cm."comment_id",
              jsonb_agg(DISTINCT cm."user_id"::text) AS user_ids
            FROM "comment_mentions" cm
            INNER JOIN "users" u ON u."id" = cm."user_id"
            GROUP BY cm."comment_id"
          ) sub
          WHERE c."id" = sub."comment_id";

          DROP TABLE "comment_mentions" CASCADE;
        END IF;
      END $$;
    `);

    // 3. Add a partial GIN index on non-empty mentioned_user_ids for efficient containment queries
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_comments_mentioned_user_ids_gin"
      ON "comments" USING GIN ("mentioned_user_ids" jsonb_path_ops)
      WHERE jsonb_array_length("mentioned_user_ids") > 0;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 1. Recreate comment_mentions table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "comment_mentions" (
        "comment_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_comment_mentions" PRIMARY KEY ("comment_id", "user_id")
      );
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_comment_mentions_comment_user"
      ON "comment_mentions" ("comment_id", "user_id");
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_comment_mentions_comment_id'
        ) THEN
          ALTER TABLE "comment_mentions"
          ADD CONSTRAINT "FK_comment_mentions_comment_id"
          FOREIGN KEY ("comment_id") REFERENCES "comments"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_comment_mentions_user_id'
        ) THEN
          ALTER TABLE "comment_mentions"
          ADD CONSTRAINT "FK_comment_mentions_user_id"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    // 2. Backfill comment_mentions from comments.mentioned_user_ids
    await queryRunner.query(`
      INSERT INTO "comment_mentions" ("comment_id", "user_id")
      SELECT c."id", elem::uuid
      FROM "comments" c
      CROSS JOIN LATERAL jsonb_array_elements_text(c."mentioned_user_ids") AS elem
      INNER JOIN "users" u ON u."id" = elem::uuid
      ON CONFLICT ("comment_id", "user_id") DO NOTHING;
    `);

    // 3. Drop GIN index and JSONB column
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_comments_mentioned_user_ids_gin";
    `);

    await queryRunner.query(`
      ALTER TABLE "comments"
      DROP COLUMN IF EXISTS "mentioned_user_ids";
    `);
  }
}
