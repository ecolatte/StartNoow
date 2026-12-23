-- NOTE: vector extension requires pgvector to be installed on PostgreSQL server
-- If pgvector is not available, embedding tables will be created without vector columns
-- CREATE EXTENSION IF NOT EXISTS vector;

-- AlterEnum: Add ADMIN to UserRole
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'ADMIN';

-- AlterTable: Add new columns to workspaces
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "agentSettings" JSONB;

-- AlterTable: Add new columns to transactions
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "isReimbursement" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable: Add new columns to projects
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "color" TEXT;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "clientId" TEXT;
ALTER TABLE "projects" ALTER COLUMN "workspaceId" DROP NOT NULL;

-- AlterTable: Add new columns to documents
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "docType" TEXT NOT NULL DEFAULT 'GENERAL';
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "folderId" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "docFolderId" TEXT;

-- AlterTable: Add new columns to tasks
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "startTime" TIMESTAMP(3);
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "endTime" TIMESTAMP(3);
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "isAllDay" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "reminderTime" TIMESTAMP(3);
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "creatorId" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "phaseId" TEXT;
ALTER TABLE "tasks" ALTER COLUMN "workspaceId" DROP NOT NULL;
ALTER TABLE "tasks" ALTER COLUMN "projectId" DROP NOT NULL;

-- CreateEnum: DocType
DO $$ BEGIN
    CREATE TYPE "DocType" AS ENUM ('GENERAL', 'CONTRACT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable: folders
CREATE TABLE IF NOT EXISTS "folders" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" TEXT,
    "workspaceId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable: doc_folders
CREATE TABLE IF NOT EXISTS "doc_folders" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "teamId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "doc_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable: project_phases
CREATE TABLE IF NOT EXISTS "project_phases" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_phases_pkey" PRIMARY KEY ("id")
);

-- CreateTable: clients
CREATE TABLE IF NOT EXISTS "clients" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "region" TEXT,
    "industry" TEXT,
    "taxId" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "bankName" TEXT,
    "bankAccount" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable: client_contacts
CREATE TABLE IF NOT EXISTS "client_contacts" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "note" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "client_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable: document_embeddings (without vector column - pgvector not installed)
CREATE TABLE IF NOT EXISTS "document_embeddings" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "document_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateTable: project_embeddings (without vector column - pgvector not installed)
CREATE TABLE IF NOT EXISTS "project_embeddings" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateIndexes
CREATE INDEX IF NOT EXISTS "folders_workspaceId_idx" ON "folders"("workspaceId");
CREATE INDEX IF NOT EXISTS "folders_parentId_idx" ON "folders"("parentId");
CREATE INDEX IF NOT EXISTS "doc_folders_ownerId_idx" ON "doc_folders"("ownerId");
CREATE INDEX IF NOT EXISTS "doc_folders_teamId_idx" ON "doc_folders"("teamId");
CREATE UNIQUE INDEX IF NOT EXISTS "doc_folders_ownerId_name_key" ON "doc_folders"("ownerId", "name");
CREATE INDEX IF NOT EXISTS "project_phases_projectId_idx" ON "project_phases"("projectId");
CREATE INDEX IF NOT EXISTS "project_phases_projectId_order_idx" ON "project_phases"("projectId", "order");
CREATE INDEX IF NOT EXISTS "projects_ownerId_idx" ON "projects"("ownerId");
CREATE INDEX IF NOT EXISTS "projects_clientId_idx" ON "projects"("clientId");
CREATE INDEX IF NOT EXISTS "documents_folderId_idx" ON "documents"("folderId");
CREATE INDEX IF NOT EXISTS "documents_docFolderId_idx" ON "documents"("docFolderId");
CREATE INDEX IF NOT EXISTS "tasks_creatorId_idx" ON "tasks"("creatorId");
CREATE INDEX IF NOT EXISTS "tasks_phaseId_idx" ON "tasks"("phaseId");
CREATE INDEX IF NOT EXISTS "clients_workspaceId_idx" ON "clients"("workspaceId");
CREATE UNIQUE INDEX IF NOT EXISTS "clients_workspaceId_name_key" ON "clients"("workspaceId", "name");
CREATE INDEX IF NOT EXISTS "client_contacts_clientId_idx" ON "client_contacts"("clientId");
CREATE INDEX IF NOT EXISTS "document_embeddings_documentId_idx" ON "document_embeddings"("documentId");
CREATE INDEX IF NOT EXISTS "project_embeddings_projectId_idx" ON "project_embeddings"("projectId");
CREATE UNIQUE INDEX IF NOT EXISTS "project_embeddings_projectId_key" ON "project_embeddings"("projectId");

-- AddForeignKeys
DO $$ BEGIN
    ALTER TABLE "folders" ADD CONSTRAINT "folders_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "folders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "folders" ADD CONSTRAINT "folders_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "doc_folders" ADD CONSTRAINT "doc_folders_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "doc_folders" ADD CONSTRAINT "doc_folders_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "project_phases" ADD CONSTRAINT "project_phases_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "projects" ADD CONSTRAINT "projects_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "documents" ADD CONSTRAINT "documents_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "documents" ADD CONSTRAINT "documents_docFolderId_fkey" FOREIGN KEY ("docFolderId") REFERENCES "doc_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "tasks" ADD CONSTRAINT "tasks_phaseId_fkey" FOREIGN KEY ("phaseId") REFERENCES "project_phases"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "clients" ADD CONSTRAINT "clients_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "client_contacts" ADD CONSTRAINT "client_contacts_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "document_embeddings" ADD CONSTRAINT "document_embeddings_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "project_embeddings" ADD CONSTRAINT "project_embeddings_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Drop old foreign key constraint that requires workspaceId to be NOT NULL
ALTER TABLE "projects" DROP CONSTRAINT IF EXISTS "projects_workspaceId_fkey";
DO $$ BEGIN
    ALTER TABLE "projects" ADD CONSTRAINT "projects_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_workspaceId_fkey";
DO $$ BEGIN
    ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_projectId_fkey";
DO $$ BEGIN
    ALTER TABLE "tasks" ADD CONSTRAINT "tasks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

