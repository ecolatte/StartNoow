-- Add portable Skill package registry and AI employee bindings.
CREATE TABLE IF NOT EXISTS "skill_definitions" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "sourceType" TEXT NOT NULL DEFAULT 'BUILT_IN',
  "upstreamUrl" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "latestPublishedVersionId" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "skill_definitions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "skill_versions" (
  "id" TEXT NOT NULL,
  "skillDefinitionId" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "contentHash" TEXT NOT NULL,
  "sourceSnapshot" JSONB NOT NULL,
  "manifestSnapshot" JSONB,
  "startnoowConfig" JSONB,
  "packageStorageRef" TEXT,
  "createdById" TEXT,
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "skill_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ai_employee_skill_bindings" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "skillDefinitionId" TEXT NOT NULL,
  "pinnedVersionId" TEXT,
  "resolutionMode" TEXT NOT NULL DEFAULT 'FOLLOW_PUBLISHED',
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "config" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ai_employee_skill_bindings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "skill_definitions_workspaceId_slug_key"
  ON "skill_definitions"("workspaceId", "slug");
CREATE UNIQUE INDEX IF NOT EXISTS "skill_definitions_global_slug_key"
  ON "skill_definitions"("slug")
  WHERE "workspaceId" IS NULL;
CREATE INDEX IF NOT EXISTS "skill_definitions_workspaceId_status_idx"
  ON "skill_definitions"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "skill_definitions_sourceType_status_idx"
  ON "skill_definitions"("sourceType", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "skill_versions_skillDefinitionId_version_key"
  ON "skill_versions"("skillDefinitionId", "version");
CREATE INDEX IF NOT EXISTS "skill_versions_skillDefinitionId_status_createdAt_idx"
  ON "skill_versions"("skillDefinitionId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "skill_versions_contentHash_idx"
  ON "skill_versions"("contentHash");

CREATE UNIQUE INDEX IF NOT EXISTS "ai_employee_skill_bindings_employeeId_skillDefinitionId_key"
  ON "ai_employee_skill_bindings"("employeeId", "skillDefinitionId");
CREATE INDEX IF NOT EXISTS "ai_employee_skill_bindings_employeeId_enabled_priority_idx"
  ON "ai_employee_skill_bindings"("employeeId", "enabled", "priority");
CREATE INDEX IF NOT EXISTS "ai_employee_skill_bindings_skillDefinitionId_enabled_idx"
  ON "ai_employee_skill_bindings"("skillDefinitionId", "enabled");
CREATE INDEX IF NOT EXISTS "ai_employee_skill_bindings_pinnedVersionId_idx"
  ON "ai_employee_skill_bindings"("pinnedVersionId");

DO $$ BEGIN
  ALTER TABLE "skill_definitions"
    ADD CONSTRAINT "skill_definitions_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "skill_versions"
    ADD CONSTRAINT "skill_versions_skillDefinitionId_fkey"
    FOREIGN KEY ("skillDefinitionId") REFERENCES "skill_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "ai_employee_skill_bindings"
    ADD CONSTRAINT "ai_employee_skill_bindings_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "ai_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "ai_employee_skill_bindings"
    ADD CONSTRAINT "ai_employee_skill_bindings_skillDefinitionId_fkey"
    FOREIGN KEY ("skillDefinitionId") REFERENCES "skill_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "ai_employee_skill_bindings"
    ADD CONSTRAINT "ai_employee_skill_bindings_pinnedVersionId_fkey"
    FOREIGN KEY ("pinnedVersionId") REFERENCES "skill_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
