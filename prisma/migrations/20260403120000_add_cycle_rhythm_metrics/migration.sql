DO $$ BEGIN
  CREATE TYPE "CycleStatus" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "cycles" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "number" INTEGER,
  "description" TEXT,
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  "status" "CycleStatus" NOT NULL DEFAULT 'PLANNED',
  "workspaceId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "irsScore" DOUBLE PRECISION,
  "prsScore" DOUBLE PRECISION,
  "executionScore" DOUBLE PRECISION,
  CONSTRAINT "cycles_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "cycles_workspaceId_idx"
ON "cycles"("workspaceId");

CREATE INDEX IF NOT EXISTS "cycles_workspaceId_status_idx"
ON "cycles"("workspaceId", "status");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cycles_workspaceId_fkey'
  ) THEN
    ALTER TABLE "cycles"
    ADD CONSTRAINT "cycles_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "cycles"
ADD COLUMN IF NOT EXISTS "executionScore" DOUBLE PRECISION;

UPDATE "cycles"
SET "executionScore" = "prsScore"
WHERE "executionScore" IS NULL
  AND "prsScore" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "user_cycle_rhythms" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "cycleId" TEXT NOT NULL,
  "irsScore" DOUBLE PRECISION NOT NULL,
  "rawLoad" DOUBLE PRECISION NOT NULL,
  "taskCount" INTEGER NOT NULL DEFAULT 0,
  "completedTaskCount" INTEGER NOT NULL DEFAULT 0,
  "riskLevel" TEXT NOT NULL,
  "breakdownJson" JSONB,
  "modelVersion" TEXT NOT NULL,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_cycle_rhythms_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "project_cycle_rhythms" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "cycleId" TEXT NOT NULL,
  "prsScore" DOUBLE PRECISION NOT NULL,
  "pressureScore" DOUBLE PRECISION NOT NULL,
  "executionScore" DOUBLE PRECISION NOT NULL,
  "loadBalanceScore" DOUBLE PRECISION NOT NULL,
  "ownershipClarityScore" DOUBLE PRECISION NOT NULL,
  "focusScore" DOUBLE PRECISION NOT NULL,
  "taskCount" INTEGER NOT NULL DEFAULT 0,
  "completedTaskCount" INTEGER NOT NULL DEFAULT 0,
  "contributorCount" INTEGER NOT NULL DEFAULT 0,
  "breakdownJson" JSONB,
  "modelVersion" TEXT NOT NULL,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_cycle_rhythms_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "workspace_cycle_rhythms" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "cycleId" TEXT NOT NULL,
  "crsScore" DOUBLE PRECISION NOT NULL,
  "pressureScore" DOUBLE PRECISION NOT NULL,
  "executionScore" DOUBLE PRECISION NOT NULL,
  "loadBalanceScore" DOUBLE PRECISION NOT NULL,
  "ownershipClarityScore" DOUBLE PRECISION NOT NULL,
  "focusScore" DOUBLE PRECISION NOT NULL,
  "taskCount" INTEGER NOT NULL DEFAULT 0,
  "completedTaskCount" INTEGER NOT NULL DEFAULT 0,
  "contributorCount" INTEGER NOT NULL DEFAULT 0,
  "breakdownJson" JSONB,
  "modelVersion" TEXT NOT NULL,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "workspace_cycle_rhythms_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_cycle_rhythms_workspaceId_userId_cycleId_key"
ON "user_cycle_rhythms"("workspaceId", "userId", "cycleId");

CREATE INDEX IF NOT EXISTS "user_cycle_rhythms_workspaceId_cycleId_idx"
ON "user_cycle_rhythms"("workspaceId", "cycleId");

CREATE INDEX IF NOT EXISTS "user_cycle_rhythms_userId_cycleId_idx"
ON "user_cycle_rhythms"("userId", "cycleId");

CREATE UNIQUE INDEX IF NOT EXISTS "project_cycle_rhythms_workspaceId_projectId_cycleId_key"
ON "project_cycle_rhythms"("workspaceId", "projectId", "cycleId");

CREATE INDEX IF NOT EXISTS "project_cycle_rhythms_workspaceId_cycleId_idx"
ON "project_cycle_rhythms"("workspaceId", "cycleId");

CREATE INDEX IF NOT EXISTS "project_cycle_rhythms_projectId_cycleId_idx"
ON "project_cycle_rhythms"("projectId", "cycleId");

CREATE UNIQUE INDEX IF NOT EXISTS "workspace_cycle_rhythms_workspaceId_cycleId_key"
ON "workspace_cycle_rhythms"("workspaceId", "cycleId");

CREATE INDEX IF NOT EXISTS "workspace_cycle_rhythms_cycleId_idx"
ON "workspace_cycle_rhythms"("cycleId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_cycle_rhythms_workspaceId_fkey'
  ) THEN
    ALTER TABLE "user_cycle_rhythms"
    ADD CONSTRAINT "user_cycle_rhythms_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_cycle_rhythms_userId_fkey'
  ) THEN
    ALTER TABLE "user_cycle_rhythms"
    ADD CONSTRAINT "user_cycle_rhythms_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_cycle_rhythms_cycleId_fkey'
  ) THEN
    ALTER TABLE "user_cycle_rhythms"
    ADD CONSTRAINT "user_cycle_rhythms_cycleId_fkey"
    FOREIGN KEY ("cycleId") REFERENCES "cycles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'project_cycle_rhythms_workspaceId_fkey'
  ) THEN
    ALTER TABLE "project_cycle_rhythms"
    ADD CONSTRAINT "project_cycle_rhythms_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'project_cycle_rhythms_projectId_fkey'
  ) THEN
    ALTER TABLE "project_cycle_rhythms"
    ADD CONSTRAINT "project_cycle_rhythms_projectId_fkey"
    FOREIGN KEY ("projectId") REFERENCES "projects"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'project_cycle_rhythms_cycleId_fkey'
  ) THEN
    ALTER TABLE "project_cycle_rhythms"
    ADD CONSTRAINT "project_cycle_rhythms_cycleId_fkey"
    FOREIGN KEY ("cycleId") REFERENCES "cycles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workspace_cycle_rhythms_workspaceId_fkey'
  ) THEN
    ALTER TABLE "workspace_cycle_rhythms"
    ADD CONSTRAINT "workspace_cycle_rhythms_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workspace_cycle_rhythms_cycleId_fkey'
  ) THEN
    ALTER TABLE "workspace_cycle_rhythms"
    ADD CONSTRAINT "workspace_cycle_rhythms_cycleId_fkey"
    FOREIGN KEY ("cycleId") REFERENCES "cycles"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
