-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "TaskRelationType" AS ENUM ('BLOCKS', 'RELATES_TO', 'DUPLICATES');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "TaskPriority" AS ENUM ('URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "ProjectStatus" AS ENUM ('PLANNED', 'STARTED', 'PAUSED', 'COMPLETED', 'CANCELED', 'BACKLOG', 'DELETED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "ProjectHealth" AS ENUM ('ON_TRACK', 'AT_RISK', 'OFF_TRACK');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "PermissionScope" AS ENUM ('WORKSPACE', 'PROJECT');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "PermissionAction" AS ENUM ('CREATE', 'READ', 'UPDATE', 'DELETE', 'MANAGE');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "SubAgentSessionState" AS ENUM ('ACTIVE', 'ARCHIVED', 'DELETED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "ClientMatchStatus" AS ENUM ('PENDING', 'MATCHED', 'SUGGEST_CREATE', 'SKIPPED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "InvoiceType" AS ENUM ('VAT_SPECIAL', 'VAT_NORMAL', 'VAT_ELECTRONIC', 'VAT_ROLL', 'RECEIPT', 'OTHER');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "InvoiceDirection" AS ENUM ('INPUT', 'OUTPUT');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "InvoiceStatus" AS ENUM ('PENDING', 'VERIFIED', 'CERTIFIED', 'DEDUCTED', 'MATCHED', 'VOIDED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- CreateEnum
DO $$
BEGIN
    CREATE TYPE "BudgetAlertType" AS ENUM ('WARNING_80', 'WARNING_90', 'EXCEEDED');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AlterEnum
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_enum e ON e.enumtypid = t.oid
        WHERE t.typname = 'NotificationType'
          AND e.enumlabel = 'REALTIME_EVENT'
    ) THEN
        ALTER TYPE "NotificationType" ADD VALUE 'REALTIME_EVENT';
    END IF;
END $$;

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_enum e ON e.enumtypid = t.oid
        WHERE t.typname = 'TaskStatus'
          AND e.enumlabel = 'BACKLOG'
    ) THEN
        ALTER TYPE "TaskStatus" ADD VALUE 'BACKLOG';
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_enum e ON e.enumtypid = t.oid
        WHERE t.typname = 'TaskStatus'
          AND e.enumlabel = 'DELETED'
    ) THEN
        ALTER TYPE "TaskStatus" ADD VALUE 'DELETED';
    END IF;
END $$;

-- AlterEnum
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_enum e ON e.enumtypid = t.oid
        WHERE t.typname = 'UserRole'
          AND e.enumlabel = 'EXTERNAL'
    ) THEN
        ALTER TYPE "UserRole" ADD VALUE 'EXTERNAL';
    END IF;
END $$;

-- DropForeignKey
ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_adminId_fkey";

-- DropForeignKey
ALTER TABLE "task_execution_memory" DROP CONSTRAINT IF EXISTS "task_execution_memory_executionThreadId_fkey";

-- AlterTable
ALTER TABLE "agent_runs" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "ai_employees" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "ai_usage_logs" ADD COLUMN IF NOT EXISTS "source" TEXT;

-- AlterTable
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "createdById" TEXT;

-- AlterTable
ALTER TABLE "cycles" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "execution_threads" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "local_access_tokens" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "project_cycle_rhythms" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "project_repository_bindings" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "health" "ProjectHealth" NOT NULL DEFAULT 'ON_TRACK';
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "icon" TEXT;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "identifier" TEXT;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "isPersonal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "summary" TEXT;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "taskCounter" INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'projects'
          AND column_name = 'status'
          AND udt_name <> 'ProjectStatus'
    ) THEN
        ALTER TABLE "projects" ALTER COLUMN "status" DROP DEFAULT;
        EXECUTE $sql$
            ALTER TABLE "projects"
            ALTER COLUMN "status" TYPE "ProjectStatus"
            USING (
                CASE
                    WHEN "status" IS NULL THEN 'PLANNED'
                    WHEN LOWER(BTRIM("status"::text)) IN ('active', 'started', 'start', 'in_progress', 'in progress', 'ongoing') THEN 'STARTED'
                    WHEN LOWER(BTRIM("status"::text)) IN ('paused', 'pause', 'on_hold', 'on hold') THEN 'PAUSED'
                    WHEN LOWER(BTRIM("status"::text)) IN ('completed', 'complete', 'done', 'finished') THEN 'COMPLETED'
                    WHEN LOWER(BTRIM("status"::text)) IN ('canceled', 'cancelled') THEN 'CANCELED'
                    WHEN LOWER(BTRIM("status"::text)) IN ('backlog', 'delayed') THEN 'BACKLOG'
                    WHEN LOWER(BTRIM("status"::text)) IN ('deleted') THEN 'DELETED'
                    ELSE 'PLANNED'
                END
            )::"ProjectStatus"
        $sql$;
    END IF;
END $$;

ALTER TABLE "projects" ALTER COLUMN "status" SET DEFAULT 'PLANNED';

-- AlterTable
ALTER TABLE "repositories" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "repository_document_sync_bindings" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "run_attempts" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "run_preflight_checks" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "runtime_profiles" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "sub_agent_runs" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "task_execution_memory" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "complexity" DOUBLE PRECISION NOT NULL DEFAULT 1;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "estimate" DOUBLE PRECISION;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "isRecurrent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "loadScore" DOUBLE PRECISION;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "number" INTEGER;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "risk" DOUBLE PRECISION NOT NULL DEFAULT 1;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "timeCost" DOUBLE PRECISION NOT NULL DEFAULT 1;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'tasks'
          AND column_name = 'priority'
          AND udt_name <> 'TaskPriority'
    ) THEN
        ALTER TABLE "tasks" ALTER COLUMN "priority" DROP DEFAULT;
        EXECUTE $sql$
            ALTER TABLE "tasks"
            ALTER COLUMN "priority" TYPE "TaskPriority"
            USING (
                CASE
                    WHEN "priority" IS NULL THEN 'NONE'
                    WHEN LOWER(BTRIM("priority"::text)) IN ('urgent', '紧急') THEN 'URGENT'
                    WHEN LOWER(BTRIM("priority"::text)) IN ('high', '高') THEN 'HIGH'
                    WHEN LOWER(BTRIM("priority"::text)) IN ('medium', '中') THEN 'MEDIUM'
                    WHEN LOWER(BTRIM("priority"::text)) IN ('low', '低') THEN 'LOW'
                    WHEN LOWER(BTRIM("priority"::text)) IN ('none', '无') THEN 'NONE'
                    WHEN BTRIM("priority"::text) IN ('4', '5') THEN 'URGENT'
                    WHEN BTRIM("priority"::text) = '3' THEN 'HIGH'
                    WHEN BTRIM("priority"::text) = '2' THEN 'MEDIUM'
                    WHEN BTRIM("priority"::text) = '1' THEN 'LOW'
                    ELSE 'NONE'
                END
            )::"TaskPriority"
        $sql$;
    END IF;
END $$;

ALTER TABLE "tasks" ALTER COLUMN "priority" SET DEFAULT 'NONE';

-- AlterTable
ALTER TABLE "user_cycle_rhythms" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "defaultWorkspaceId" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "workspace_ai_connections" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "workspace_cycle_rhythms" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "displayName" TEXT;
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "taskCounter" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "taskPrefix" TEXT NOT NULL DEFAULT 'TASK';

-- CreateTable
CREATE TABLE IF NOT EXISTS "project_labels" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_labels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "project_activities" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "field" TEXT,
    "oldValue" TEXT,
    "newValue" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "project_updates" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "health" "ProjectHealth" NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "project_update_comments" (
    "id" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_update_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "task_assignees" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_assignees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "time_entries" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "description" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "duration" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "time_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "task_relations" (
    "id" TEXT NOT NULL,
    "blockingTaskId" TEXT NOT NULL,
    "blockedTaskId" TEXT NOT NULL,
    "relationType" "TaskRelationType" NOT NULL DEFAULT 'BLOCKS',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_relations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "task_templates" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "titleTemplate" TEXT,
    "bodyTemplate" TEXT,
    "defaultStatus" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "defaultPriority" "TaskPriority" NOT NULL DEFAULT 'NONE',
    "defaultLabelIds" TEXT[],
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "creatorId" TEXT,

    CONSTRAINT "task_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "task_embeddings" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" vector(1024),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "client_embeddings" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" vector(1024),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "labels" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "labels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "task_comments" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "task_activities" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "field" TEXT,
    "oldValue" TEXT,
    "newValue" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "role_permissions" (
    "id" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "scope" "PermissionScope" NOT NULL,
    "resource" "PermissionResource" NOT NULL,
    "action" "PermissionAction" NOT NULL,
    "allowed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "permission_rules" (
    "id" TEXT NOT NULL,
    "resource" "PermissionResource" NOT NULL,
    "ruleName" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "permission_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "user_ai_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT,
    "industry" TEXT,
    "communicationStyle" TEXT,
    "workingHoursStart" TEXT,
    "workingHoursEnd" TEXT,
    "timezone" TEXT,
    "lunchTimeStart" TEXT DEFAULT '12:00',
    "lunchTimeEnd" TEXT DEFAULT '13:00',
    "sleepTimeStart" TEXT DEFAULT '23:00',
    "wakeUpTime" TEXT DEFAULT '07:00',
    "taskTypeTimePreferences" JSONB,
    "energyPattern" TEXT DEFAULT 'BALANCED',
    "autoScheduleEnabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultTaskDuration" INTEGER DEFAULT 60,
    "preferredPriority" TEXT,
    "avgTaskDuration" DOUBLE PRECISION,
    "peakProductivityHours" INTEGER[],
    "commonTaskTypes" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_ai_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "user_behavior_logs" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "action" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_behavior_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "task_weight_preferences" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "sampleCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "task_weight_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "sub_agent_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "title" TEXT,
    "summary" TEXT,
    "state" "SubAgentSessionState" NOT NULL DEFAULT 'ACTIVE',
    "turnCount" INTEGER NOT NULL DEFAULT 0,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sub_agent_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "sub_agent_messages" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "toolCalls" JSONB,
    "toolResults" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sub_agent_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "invoices" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "invoiceNo" TEXT NOT NULL,
    "invoiceCode" TEXT,
    "invoiceType" "InvoiceType" NOT NULL,
    "direction" "InvoiceDirection" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "taxAmount" DECIMAL(12,2) NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "taxRate" DOUBLE PRECISION NOT NULL,
    "sellerName" TEXT,
    "sellerTaxId" TEXT,
    "buyerName" TEXT,
    "buyerTaxId" TEXT,
    "sellerClientId" TEXT,
    "buyerClientId" TEXT,
    "invoiceDate" TIMESTAMP(3) NOT NULL,
    "checkDate" TIMESTAMP(3),
    "certifyDate" TIMESTAMP(3),
    "deductDate" TIMESTAMP(3),
    "status" "InvoiceStatus" NOT NULL,
    "attachments" TEXT[],
    "ocrData" JSONB,
    "ocrConfidence" DOUBLE PRECISION,
    "clientMatchStatus" "ClientMatchStatus" NOT NULL DEFAULT 'PENDING',
    "clientMatchData" JSONB,
    "transactionId" TEXT,
    "projectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "historical_financial_data" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER,
    "quarter" INTEGER,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "historical_financial_data_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "budget_alerts" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "alertType" "BudgetAlertType" NOT NULL,
    "threshold" DOUBLE PRECISION NOT NULL,
    "actualValue" DOUBLE PRECISION NOT NULL,
    "triggeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dismissed" BOOLEAN NOT NULL DEFAULT false,
    "dismissedAt" TIMESTAMP(3),
    "dismissedById" TEXT,

    CONSTRAINT "budget_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "_TaskLabels" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_labels_projectId_idx" ON "project_labels"("projectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_labels_labelId_idx" ON "project_labels"("labelId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "project_labels_projectId_labelId_key" ON "project_labels"("projectId", "labelId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_activities_projectId_idx" ON "project_activities"("projectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_activities_userId_idx" ON "project_activities"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_activities_createdAt_idx" ON "project_activities"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_updates_projectId_idx" ON "project_updates"("projectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_updates_authorId_idx" ON "project_updates"("authorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_updates_createdAt_idx" ON "project_updates"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_update_comments_updateId_idx" ON "project_update_comments"("updateId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_update_comments_authorId_idx" ON "project_update_comments"("authorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_assignees_taskId_idx" ON "task_assignees"("taskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_assignees_userId_idx" ON "task_assignees"("userId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "task_assignees_taskId_userId_key" ON "task_assignees"("taskId", "userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "time_entries_taskId_idx" ON "time_entries"("taskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "time_entries_userId_idx" ON "time_entries"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_relations_blockingTaskId_idx" ON "task_relations"("blockingTaskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_relations_blockedTaskId_idx" ON "task_relations"("blockedTaskId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "task_relations_blockingTaskId_blockedTaskId_key" ON "task_relations"("blockingTaskId", "blockedTaskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_templates_workspaceId_idx" ON "task_templates"("workspaceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_templates_creatorId_idx" ON "task_templates"("creatorId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "task_embeddings_taskId_key" ON "task_embeddings"("taskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_embeddings_taskId_idx" ON "task_embeddings"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "client_embeddings_clientId_key" ON "client_embeddings"("clientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "client_embeddings_clientId_idx" ON "client_embeddings"("clientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "labels_workspaceId_idx" ON "labels"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "labels_workspaceId_name_key" ON "labels"("workspaceId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_comments_taskId_idx" ON "task_comments"("taskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_comments_authorId_idx" ON "task_comments"("authorId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_activities_taskId_idx" ON "task_activities"("taskId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_activities_userId_idx" ON "task_activities"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_activities_createdAt_idx" ON "task_activities"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "role_permissions_role_idx" ON "role_permissions"("role");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "role_permissions_scope_idx" ON "role_permissions"("scope");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "role_permissions_role_scope_idx" ON "role_permissions"("role", "scope");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "role_permissions_role_scope_resource_action_key" ON "role_permissions"("role", "scope", "resource", "action");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "permission_rules_resource_ruleName_key" ON "permission_rules"("resource", "ruleName");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "user_ai_profiles_userId_key" ON "user_ai_profiles"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_ai_profiles_userId_idx" ON "user_ai_profiles"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_behavior_logs_profileId_idx" ON "user_behavior_logs"("profileId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_behavior_logs_profileId_createdAt_idx" ON "user_behavior_logs"("profileId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_behavior_logs_workspaceId_idx" ON "user_behavior_logs"("workspaceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_behavior_logs_workspaceId_createdAt_type_idx" ON "user_behavior_logs"("workspaceId", "createdAt", "type");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_behavior_logs_type_idx" ON "user_behavior_logs"("type");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_behavior_logs_createdAt_idx" ON "user_behavior_logs"("createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_weight_preferences_profileId_idx" ON "task_weight_preferences"("profileId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "task_weight_preferences_category_idx" ON "task_weight_preferences"("category");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "task_weight_preferences_profileId_category_dimension_key" ON "task_weight_preferences"("profileId", "category", "dimension");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sub_agent_sessions_userId_idx" ON "sub_agent_sessions"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sub_agent_sessions_workspaceId_idx" ON "sub_agent_sessions"("workspaceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sub_agent_sessions_userId_roleId_idx" ON "sub_agent_sessions"("userId", "roleId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sub_agent_sessions_userId_state_idx" ON "sub_agent_sessions"("userId", "state");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sub_agent_sessions_lastActiveAt_idx" ON "sub_agent_sessions"("lastActiveAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sub_agent_messages_sessionId_idx" ON "sub_agent_messages"("sessionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sub_agent_messages_sessionId_createdAt_idx" ON "sub_agent_messages"("sessionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "invoices_transactionId_key" ON "invoices"("transactionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "invoices_workspaceId_direction_idx" ON "invoices"("workspaceId", "direction");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "invoices_workspaceId_invoiceDate_idx" ON "invoices"("workspaceId", "invoiceDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "invoices_workspaceId_status_idx" ON "invoices"("workspaceId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "invoices_workspaceId_clientMatchStatus_idx" ON "invoices"("workspaceId", "clientMatchStatus");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "invoices_transactionId_idx" ON "invoices"("transactionId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "invoices_sellerClientId_idx" ON "invoices"("sellerClientId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "invoices_buyerClientId_idx" ON "invoices"("buyerClientId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "invoices_workspaceId_invoiceNo_invoiceCode_key" ON "invoices"("workspaceId", "invoiceNo", "invoiceCode");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "historical_financial_data_workspaceId_reportType_idx" ON "historical_financial_data"("workspaceId", "reportType");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "historical_financial_data_workspaceId_year_idx" ON "historical_financial_data"("workspaceId", "year");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "historical_financial_data_workspaceId_reportType_year_month_key" ON "historical_financial_data"("workspaceId", "reportType", "year", "month", "quarter");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "budget_alerts_projectId_idx" ON "budget_alerts"("projectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "budget_alerts_projectId_dismissed_idx" ON "budget_alerts"("projectId", "dismissed");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "budget_alerts_triggeredAt_idx" ON "budget_alerts"("triggeredAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "_TaskLabels_AB_unique" ON "_TaskLabels"("A", "B");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "_TaskLabels_B_index" ON "_TaskLabels"("B");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ai_usage_logs_source_idx" ON "ai_usage_logs"("source");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "clients_workspaceId_taxId_key" ON "clients"("workspaceId", "taxId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "documents_workspaceId_projectId_idx" ON "documents"("workspaceId", "projectId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "documents_workspaceId_deletedAt_idx" ON "documents"("workspaceId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "projects_workspaceId_identifier_key" ON "projects"("workspaceId", "identifier");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tasks_workspaceId_idx" ON "tasks"("workspaceId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tasks_workspaceId_deletedAt_idx" ON "tasks"("workspaceId", "deletedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tasks_workspaceId_dueDate_idx" ON "tasks"("workspaceId", "dueDate");

-- Backfill task.number before enforcing uniqueness.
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
            WITH normalized AS (
                SELECT
                    t."id",
                    t."workspaceId",
                    t."createdAt",
                    CASE
                        WHEN t."number" IS NOT NULL
                            AND t."number" > 0
                            AND ROW_NUMBER() OVER (
                                PARTITION BY t."workspaceId", t."number"
                                ORDER BY t."createdAt" ASC, t."id" ASC
                            ) = 1
                        THEN t."number"
                        ELSE NULL
                    END AS preserved_number
                FROM "tasks" t
            ),
            maxima AS (
                SELECT
                    n."workspaceId",
                    COALESCE(MAX(n.preserved_number), 0) AS max_number
                FROM normalized n
                GROUP BY n."workspaceId"
            ),
            to_fill AS (
                SELECT
                    n."id",
                    m.max_number
                        + ROW_NUMBER() OVER (
                            PARTITION BY n."workspaceId"
                            ORDER BY n."createdAt" ASC, n."id" ASC
                        ) AS new_number
                FROM normalized n
                JOIN maxima m ON m."workspaceId" = n."workspaceId"
                WHERE n.preserved_number IS NULL
            )
            UPDATE "tasks" t
            SET "number" = f.new_number
            FROM to_fill f
            WHERE t."id" = f."id"
        $sql$;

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

ALTER TABLE "tasks" ALTER COLUMN "number" SET DEFAULT 0;
UPDATE "tasks" SET "number" = 0 WHERE "number" IS NULL;
ALTER TABLE "tasks" ALTER COLUMN "number" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "tasks_workspaceId_number_key" ON "tasks"("workspaceId", "number");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "transactions_workspaceId_type_idx" ON "transactions"("workspaceId", "type");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "transactions_workspaceId_bankDate_idx" ON "transactions"("workspaceId", "bankDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "transactions_createdById_workspaceId_idx" ON "transactions"("createdById", "workspaceId");

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "users" ADD CONSTRAINT "users_defaultWorkspaceId_fkey" FOREIGN KEY ("defaultWorkspaceId") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "project_labels" ADD CONSTRAINT "project_labels_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "project_activities" ADD CONSTRAINT "project_activities_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "project_update_comments" ADD CONSTRAINT "project_update_comments_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "project_updates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "project_update_comments" ADD CONSTRAINT "project_update_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_relations" ADD CONSTRAINT "task_relations_blockingTaskId_fkey" FOREIGN KEY ("blockingTaskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_relations" ADD CONSTRAINT "task_relations_blockedTaskId_fkey" FOREIGN KEY ("blockedTaskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "clients" ADD CONSTRAINT "clients_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_embeddings" ADD CONSTRAINT "task_embeddings_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "client_embeddings" ADD CONSTRAINT "client_embeddings_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "labels" ADD CONSTRAINT "labels_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_activities" ADD CONSTRAINT "task_activities_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "user_behavior_logs" ADD CONSTRAINT "user_behavior_logs_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "user_ai_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "task_weight_preferences" ADD CONSTRAINT "task_weight_preferences_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "user_ai_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "sub_agent_messages" ADD CONSTRAINT "sub_agent_messages_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "sub_agent_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_sellerClientId_fkey" FOREIGN KEY ("sellerClientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_buyerClientId_fkey" FOREIGN KEY ("buyerClientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "invoices" ADD CONSTRAINT "invoices_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "historical_financial_data" ADD CONSTRAINT "historical_financial_data_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "historical_financial_data" ADD CONSTRAINT "historical_financial_data_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "budget_alerts" ADD CONSTRAINT "budget_alerts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "_TaskLabels" ADD CONSTRAINT "_TaskLabels_A_fkey" FOREIGN KEY ("A") REFERENCES "labels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$
BEGIN
    ALTER TABLE "_TaskLabels" ADD CONSTRAINT "_TaskLabels_B_fkey" FOREIGN KEY ("B") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
