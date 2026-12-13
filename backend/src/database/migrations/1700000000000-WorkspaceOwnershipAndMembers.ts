import { MigrationInterface, QueryRunner } from 'typeorm';

export class WorkspaceOwnershipAndMembers1700000000000
  implements MigrationInterface
{
  name = 'WorkspaceOwnershipAndMembers1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Ensure WorkspaceRole enum exists
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'workspace_role_enum' OR typname = 'workspaces_members_role_enum') THEN
          CREATE TYPE "workspace_role_enum" AS ENUM('OWNER', 'ADMIN', 'MEMBER', 'VIEWER');
        END IF;
      END $$;
    `);

    // Ensure workspaces table has owner_id and indexes
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workspaces" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "slug" character varying NOT NULL,
        "description" text,
        "owner_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_workspaces_slug" UNIQUE ("slug"),
        CONSTRAINT "PK_workspaces_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspaces_owner_id" ON "workspaces" ("owner_id");
    `);

    // Ensure workspace_members table exists with constraints and indexes
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workspace_members" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspace_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "role" "workspace_role_enum" NOT NULL DEFAULT 'MEMBER',
        "joined_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_workspace_members_workspace_user" UNIQUE ("workspace_id", "user_id"),
        CONSTRAINT "PK_workspace_members_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspace_members_workspace_id" ON "workspace_members" ("workspace_id");
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_workspace_members_user_id" ON "workspace_members" ("user_id");
    `);

    // Add foreign keys if not exists
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints 
          WHERE constraint_name = 'FK_workspaces_owner_id'
        ) THEN
          ALTER TABLE "workspaces" 
          ADD CONSTRAINT "FK_workspaces_owner_id" 
          FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints 
          WHERE constraint_name = 'FK_workspace_members_workspace_id'
        ) THEN
          ALTER TABLE "workspace_members" 
          ADD CONSTRAINT "FK_workspace_members_workspace_id" 
          FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints 
          WHERE constraint_name = 'FK_workspace_members_user_id'
        ) THEN
          ALTER TABLE "workspace_members" 
          ADD CONSTRAINT "FK_workspace_members_user_id" 
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "workspace_members";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "workspaces";`);
  }
}
