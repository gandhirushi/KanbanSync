import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkspaceInvitations1759000000000
  implements MigrationInterface
{
  name = 'CreateWorkspaceInvitations1759000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_type WHERE typname = 'workspace_invitations_status_enum'
        ) THEN
          CREATE TYPE "workspace_invitations_status_enum" AS ENUM (
            'PENDING',
            'ACCEPTED',
            'EXPIRED',
            'REVOKED'
          );
        END IF;
      END
      $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workspace_invitations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspace_id" uuid NOT NULL,
        "invited_by_user_id" uuid NOT NULL,
        "invited_email" character varying(320) NOT NULL,
        "role" "workspace_members_role_enum" NOT NULL DEFAULT 'MEMBER',
        "token_hash" character varying(64) NOT NULL,
        "status" "workspace_invitations_status_enum" NOT NULL DEFAULT 'PENDING',
        "personal_message" text NULL,
        "expires_at" TIMESTAMPTZ NOT NULL,
        "accepted_at" TIMESTAMPTZ NULL,
        "accepted_by_user_id" uuid NULL,
        "revoked_at" TIMESTAMPTZ NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "created_by_id" uuid NULL,
        "updated_by_id" uuid NULL,
        CONSTRAINT "PK_workspace_invitations_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_workspace_invitations_token_hash" UNIQUE ("token_hash"),
        CONSTRAINT "FK_workspace_invitations_workspace" FOREIGN KEY ("workspace_id")
          REFERENCES "workspaces"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_workspace_invitations_invited_by" FOREIGN KEY ("invited_by_user_id")
          REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_workspace_invitations_accepted_by" FOREIGN KEY ("accepted_by_user_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_workspace_invitations_created_by" FOREIGN KEY ("created_by_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_workspace_invitations_updated_by" FOREIGN KEY ("updated_by_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspace_invitations_workspace"
      ON "workspace_invitations" ("workspace_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspace_invitations_invited_by"
      ON "workspace_invitations" ("invited_by_user_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspace_invitations_email"
      ON "workspace_invitations" ("invited_email");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspace_invitations_status"
      ON "workspace_invitations" ("status");
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_workspace_invitations_active_pending"
      ON "workspace_invitations" ("workspace_id", LOWER("invited_email"))
      WHERE "status" = 'PENDING';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "UQ_workspace_invitations_active_pending";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_workspace_invitations_status";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_workspace_invitations_email";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_workspace_invitations_invited_by";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_workspace_invitations_workspace";
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "workspace_invitations";`);
    await queryRunner.query(`
      DROP TYPE IF EXISTS "workspace_invitations_status_enum";
    `);
  }
}
