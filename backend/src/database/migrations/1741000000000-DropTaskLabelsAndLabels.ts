import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropTaskLabelsAndLabels1741000000000 implements MigrationInterface {
  name = 'DropTaskLabelsAndLabels1741000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "task_labels" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "labels" CASCADE;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "labels" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "workspace_id" uuid NOT NULL,
        "name" character varying NOT NULL,
        "color" character varying NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_labels_id" PRIMARY KEY ("id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_labels_workspace_id" ON "labels" ("workspace_id");
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_labels_workspace_id'
        ) THEN
          ALTER TABLE "labels"
          ADD CONSTRAINT "FK_labels_workspace_id"
          FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "task_labels" (
        "task_id" uuid NOT NULL,
        "label_id" uuid NOT NULL,
        CONSTRAINT "PK_task_labels" PRIMARY KEY ("task_id", "label_id")
      );
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_task_labels_task_id'
        ) THEN
          ALTER TABLE "task_labels"
          ADD CONSTRAINT "FK_task_labels_task_id"
          FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.table_constraints
          WHERE constraint_name = 'FK_task_labels_label_id'
        ) THEN
          ALTER TABLE "task_labels"
          ADD CONSTRAINT "FK_task_labels_label_id"
          FOREIGN KEY ("label_id") REFERENCES "labels"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END $$;
    `);
  }
}
