-- Enterprise Library MVP
-- Knowledge Layer foundation for StartNoow Memory System.

ALTER TYPE "PermissionResource" ADD VALUE IF NOT EXISTS 'ENTERPRISE_LIBRARY';

DO $$ BEGIN
    CREATE TYPE "FileSource" AS ENUM ('WEB_UPLOAD', 'DESKTOP_CLIENT', 'MOBILE_UPLOAD', 'THIRD_PARTY_IMPORT');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE "FileObjectStatus" AS ENUM ('UPLOADED', 'PROCESSING', 'PROCESSED', 'FAILED', 'ARCHIVED', 'DELETED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE "KnowledgeSourceType" AS ENUM (
        'COMPANY_INTRO',
        'PRODUCT_INFO',
        'SERVICE_INFO',
        'CONTRACT_TEMPLATE',
        'POLICY',
        'FAQ',
        'CASE_STUDY',
        'SALES_MATERIAL',
        'BRAND_ASSET',
        'PROJECT_DOCUMENT',
        'FINANCIAL_DOCUMENT',
        'LEGAL_DOCUMENT',
        'OPERATION_MANUAL',
        'CUSTOM'
    );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE "SensitivityLevel" AS ENUM ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE "KnowledgeParseStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE "KnowledgeSummaryStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE "KnowledgeIndexStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE "EmbeddingStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    CREATE TYPE "EnterpriseAssetCandidateStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'MERGED', 'NEEDS_REVIEW');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "file_objects" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "filename" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "fileExt" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageUrl" TEXT,
    "checksum" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "source" "FileSource" NOT NULL DEFAULT 'WEB_UPLOAD',
    "status" "FileObjectStatus" NOT NULL DEFAULT 'UPLOADED',
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "file_objects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "knowledge_sources" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "fileObjectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "sourceType" "KnowledgeSourceType" NOT NULL DEFAULT 'CUSTOM',
    "sensitivityLevel" "SensitivityLevel" NOT NULL DEFAULT 'INTERNAL',
    "allowedAgentTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "deniedAgentTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "canUseForExternalResponse" BOOLEAN NOT NULL DEFAULT false,
    "requireHumanApproval" BOOLEAN NOT NULL DEFAULT false,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "parseStatus" "KnowledgeParseStatus" NOT NULL DEFAULT 'PENDING',
    "summaryStatus" "KnowledgeSummaryStatus" NOT NULL DEFAULT 'PENDING',
    "indexStatus" "KnowledgeIndexStatus" NOT NULL DEFAULT 'PENDING',
    "extractedText" TEXT,
    "summary" TEXT,
    "tokenCount" INTEGER,
    "chunkCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "lastProcessedAt" TIMESTAMP(3),
    "assetCandidateStatus" TEXT,
    "assetCandidateType" TEXT,
    "extractionMetadata" JSONB,
    "promotedEnterpriseAssetId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "knowledge_sources_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "knowledge_chunks" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "summary" TEXT,
    "sectionTitle" TEXT,
    "pageNumber" INTEGER,
    "sheetName" TEXT,
    "slideNumber" INTEGER,
    "tokenCount" INTEGER,
    "embeddingStatus" "EmbeddingStatus" NOT NULL DEFAULT 'PENDING',
    "sensitivityLevel" "SensitivityLevel" NOT NULL DEFAULT 'INTERNAL',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "knowledge_chunk_embeddings" (
    "id" TEXT NOT NULL,
    "chunkId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" vector(1024),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "knowledge_chunk_embeddings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "enterprise_asset_candidates" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "sourceId" TEXT,
    "sourceChunkIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "assetType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "structuredData" JSONB,
    "suggestedSensitivityLevel" "SensitivityLevel" NOT NULL DEFAULT 'INTERNAL',
    "suggestedAllowedAgentTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "importance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "evidence" JSONB,
    "status" "EnterpriseAssetCandidateStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "enterprise_asset_candidates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "file_objects_workspaceId_idx" ON "file_objects"("workspaceId");
CREATE INDEX IF NOT EXISTS "file_objects_projectId_idx" ON "file_objects"("projectId");
CREATE INDEX IF NOT EXISTS "file_objects_uploadedById_idx" ON "file_objects"("uploadedById");
CREATE INDEX IF NOT EXISTS "file_objects_status_idx" ON "file_objects"("status");
CREATE INDEX IF NOT EXISTS "file_objects_fileExt_idx" ON "file_objects"("fileExt");

CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_sources_fileObjectId_key" ON "knowledge_sources"("fileObjectId");
CREATE INDEX IF NOT EXISTS "knowledge_sources_workspaceId_idx" ON "knowledge_sources"("workspaceId");
CREATE INDEX IF NOT EXISTS "knowledge_sources_projectId_idx" ON "knowledge_sources"("projectId");
CREATE INDEX IF NOT EXISTS "knowledge_sources_sourceType_idx" ON "knowledge_sources"("sourceType");
CREATE INDEX IF NOT EXISTS "knowledge_sources_sensitivityLevel_idx" ON "knowledge_sources"("sensitivityLevel");
CREATE INDEX IF NOT EXISTS "knowledge_sources_parseStatus_idx" ON "knowledge_sources"("parseStatus");
CREATE INDEX IF NOT EXISTS "knowledge_sources_summaryStatus_idx" ON "knowledge_sources"("summaryStatus");
CREATE INDEX IF NOT EXISTS "knowledge_sources_indexStatus_idx" ON "knowledge_sources"("indexStatus");

CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_chunks_sourceId_chunkIndex_key" ON "knowledge_chunks"("sourceId", "chunkIndex");
CREATE INDEX IF NOT EXISTS "knowledge_chunks_workspaceId_idx" ON "knowledge_chunks"("workspaceId");
CREATE INDEX IF NOT EXISTS "knowledge_chunks_sourceId_idx" ON "knowledge_chunks"("sourceId");
CREATE INDEX IF NOT EXISTS "knowledge_chunks_chunkIndex_idx" ON "knowledge_chunks"("chunkIndex");
CREATE INDEX IF NOT EXISTS "knowledge_chunks_embeddingStatus_idx" ON "knowledge_chunks"("embeddingStatus");
CREATE INDEX IF NOT EXISTS "knowledge_chunks_sensitivityLevel_idx" ON "knowledge_chunks"("sensitivityLevel");

CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_chunk_embeddings_chunkId_key" ON "knowledge_chunk_embeddings"("chunkId");
CREATE INDEX IF NOT EXISTS "knowledge_chunk_embeddings_chunkId_idx" ON "knowledge_chunk_embeddings"("chunkId");

CREATE INDEX IF NOT EXISTS "enterprise_asset_candidates_workspaceId_idx" ON "enterprise_asset_candidates"("workspaceId");
CREATE INDEX IF NOT EXISTS "enterprise_asset_candidates_sourceId_idx" ON "enterprise_asset_candidates"("sourceId");
CREATE INDEX IF NOT EXISTS "enterprise_asset_candidates_status_idx" ON "enterprise_asset_candidates"("status");

DO $$ BEGIN
    ALTER TABLE "file_objects" ADD CONSTRAINT "file_objects_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "file_objects" ADD CONSTRAINT "file_objects_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "file_objects" ADD CONSTRAINT "file_objects_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_fileObjectId_fkey" FOREIGN KEY ("fileObjectId") REFERENCES "file_objects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "knowledge_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "knowledge_chunk_embeddings" ADD CONSTRAINT "knowledge_chunk_embeddings_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "knowledge_chunks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "enterprise_asset_candidates" ADD CONSTRAINT "enterprise_asset_candidates_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "enterprise_asset_candidates" ADD CONSTRAINT "enterprise_asset_candidates_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "knowledge_sources"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
