-- Migration: Remove leadId from projects, add EXTERNAL role to ProjectMemberRole
-- This migration:
-- 1. Migrates existing leadId data to ProjectMember table with OWNER role
-- 2. Removes MANAGER from ProjectMemberRole and adds EXTERNAL
-- 3. Drops leadId column from projects table

-- Step 0: Bootstrap missing legacy enum/table for clean shadow-database replay
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_type WHERE typname = 'ProjectMemberRole'
    ) THEN
        CREATE TYPE "ProjectMemberRole" AS ENUM ('OWNER', 'MEMBER', 'MANAGER', 'VIEWER');
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "project_members" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "ProjectMemberRole" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_members_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "project_members_projectId_userId_key" ON "project_members"("projectId", "userId");
CREATE INDEX IF NOT EXISTS "project_members_projectId_idx" ON "project_members"("projectId");
CREATE INDEX IF NOT EXISTS "project_members_userId_idx" ON "project_members"("userId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'project_members_projectId_fkey'
    ) THEN
        ALTER TABLE "project_members" ADD CONSTRAINT "project_members_projectId_fkey"
        FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Step 1: Data Migration - Create ProjectMember records for existing leadId values
-- Only insert if the user is not already a member of the project
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'projects'
          AND column_name = 'leadId'
    ) THEN
        INSERT INTO "project_members" ("id", "projectId", "userId", "role", "createdAt")
        SELECT
            gen_random_uuid()::text,
            p."id",
            p."leadId",
            'OWNER'::"ProjectMemberRole",
            NOW()
        FROM "projects" p
        WHERE p."leadId" IS NOT NULL
        AND NOT EXISTS (
            SELECT 1 FROM "project_members" pm
            WHERE pm."projectId" = p."id" AND pm."userId" = p."leadId"
        );
    END IF;
END $$;

-- Step 2: Update existing members who match leadId to OWNER role
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'projects'
          AND column_name = 'leadId'
    ) THEN
        UPDATE "project_members" pm
        SET "role" = 'OWNER'
        FROM "projects" p
        WHERE pm."projectId" = p."id"
        AND pm."userId" = p."leadId"
        AND p."leadId" IS NOT NULL
        AND pm."role" != 'OWNER';
    END IF;
END $$;

-- Step 3: AlterEnum - Replace MANAGER with EXTERNAL
BEGIN;
CREATE TYPE "ProjectMemberRole_new" AS ENUM ('OWNER', 'MEMBER', 'EXTERNAL', 'VIEWER');

-- Update any MANAGER roles to MEMBER before switching enum
UPDATE "project_members" SET "role" = 'MEMBER' WHERE "role" = 'MANAGER';

ALTER TABLE "project_members" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "project_members" ALTER COLUMN "role" TYPE "ProjectMemberRole_new" USING ("role"::text::"ProjectMemberRole_new");
ALTER TYPE "ProjectMemberRole" RENAME TO "ProjectMemberRole_old";
ALTER TYPE "ProjectMemberRole_new" RENAME TO "ProjectMemberRole";
DROP TYPE "ProjectMemberRole_old";
ALTER TABLE "project_members" ALTER COLUMN "role" SET DEFAULT 'MEMBER';
COMMIT;

-- Step 4: DropForeignKey
ALTER TABLE "projects" DROP CONSTRAINT IF EXISTS "projects_leadId_fkey";

-- Step 5: DropIndex
DROP INDEX IF EXISTS "projects_leadId_idx";

-- Step 6: AlterTable - Remove leadId column
ALTER TABLE "projects" DROP COLUMN IF EXISTS "leadId";

-- Step 7: Add foreign key constraint for project_members.userId -> users.id (if not exists)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'project_members_userId_fkey'
    ) THEN
        ALTER TABLE "project_members" ADD CONSTRAINT "project_members_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
