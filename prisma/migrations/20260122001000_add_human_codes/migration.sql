-- Add workspace counters for human-readable codes
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "projectCounter" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "documentCounter" INTEGER NOT NULL DEFAULT 0;

-- Add human-readable sequence numbers
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "number" INTEGER;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "number" INTEGER;

-- Unique within workspace (PostgreSQL UNIQUE allows multiple NULLs)
CREATE UNIQUE INDEX IF NOT EXISTS "projects_workspaceId_number_key" ON "projects"("workspaceId", "number");
CREATE UNIQUE INDEX IF NOT EXISTS "documents_workspaceId_number_key" ON "documents"("workspaceId", "number");

-- Backfill project.number for existing rows (per workspace)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'projects'
      AND column_name = 'number'
  ) THEN
    EXECUTE $sql$
      WITH project_max AS (
        SELECT "workspaceId", COALESCE(MAX("number"), 0) AS max_number
        FROM "projects"
        GROUP BY "workspaceId"
      ),
      project_to_fill AS (
        SELECT
          p."id",
          p."workspaceId",
          project_max.max_number
            + ROW_NUMBER() OVER (PARTITION BY p."workspaceId" ORDER BY p."createdAt" ASC, p."id" ASC) AS new_number
        FROM "projects" p
        JOIN project_max ON project_max."workspaceId" = p."workspaceId"
        WHERE p."number" IS NULL
      )
      UPDATE "projects" p
      SET "number" = f.new_number
      FROM project_to_fill f
      WHERE p."id" = f."id"
    $sql$;
  END IF;
END $$;

-- Backfill document.number for existing rows (per workspace)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'documents'
      AND column_name = 'number'
  ) THEN
    EXECUTE $sql$
      WITH document_max AS (
        SELECT "workspaceId", COALESCE(MAX("number"), 0) AS max_number
        FROM "documents"
        GROUP BY "workspaceId"
      ),
      document_to_fill AS (
        SELECT
          d."id",
          d."workspaceId",
          document_max.max_number
            + ROW_NUMBER() OVER (PARTITION BY d."workspaceId" ORDER BY d."createdAt" ASC, d."id" ASC) AS new_number
        FROM "documents" d
        JOIN document_max ON document_max."workspaceId" = d."workspaceId"
        WHERE d."number" IS NULL
      )
      UPDATE "documents" d
      SET "number" = f.new_number
      FROM document_to_fill f
      WHERE d."id" = f."id"
    $sql$;
  END IF;
END $$;

-- Sync counters on workspaces
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'projects'
      AND column_name = 'number'
  ) THEN
    EXECUTE $sql$
      UPDATE "workspaces" w
      SET "projectCounter" = sub.max_number
      FROM (
        SELECT "workspaceId", COALESCE(MAX("number"), 0) AS max_number
        FROM "projects"
        GROUP BY "workspaceId"
      ) sub
      WHERE w."id" = sub."workspaceId"
    $sql$;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'documents'
      AND column_name = 'number'
  ) THEN
    EXECUTE $sql$
      UPDATE "workspaces" w
      SET "documentCounter" = sub.max_number
      FROM (
        SELECT "workspaceId", COALESCE(MAX("number"), 0) AS max_number
        FROM "documents"
        GROUP BY "workspaceId"
      ) sub
      WHERE w."id" = sub."workspaceId"
    $sql$;
  END IF;
END $$;

-- Keep workspace.taskCounter in sync with existing tasks
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'tasks'
      AND column_name = 'number'
  ) THEN
    EXECUTE $sql$
      UPDATE "workspaces" w
      SET "taskCounter" = GREATEST(w."taskCounter", sub.max_number)
      FROM (
        SELECT "workspaceId", COALESCE(MAX("number"), 0) AS max_number
        FROM "tasks"
        GROUP BY "workspaceId"
      ) sub
      WHERE w."id" = sub."workspaceId"
    $sql$;
  END IF;
END $$;
