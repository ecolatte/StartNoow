-- CreateEnum: InvoiceExtractionStatus
DO $$ BEGIN
    CREATE TYPE "InvoiceExtractionStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCESS', 'FAILED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateEnum: InvoiceDraftStatus
DO $$ BEGIN
    CREATE TYPE "InvoiceDraftStatus" AS ENUM ('PENDING_CONFIRMATION', 'CONFIRMED', 'REJECTED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateEnum: InvoiceDuplicateStatus
DO $$ BEGIN
    CREATE TYPE "InvoiceDuplicateStatus" AS ENUM ('NONE', 'POSSIBLE_DUPLICATE', 'CONFIRMED_DUPLICATE');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable: invoice_files
CREATE TABLE IF NOT EXISTS "invoice_files" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageUrl" TEXT NOT NULL,
    "checksum" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invoice_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable: invoice_extraction_jobs
CREATE TABLE IF NOT EXISTS "invoice_extraction_jobs" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "invoiceFileId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "status" "InvoiceExtractionStatus" NOT NULL DEFAULT 'PENDING',
    "confidence" DOUBLE PRECISION,
    "errorMessage" TEXT,
    "rawText" TEXT,
    "rawProviderResponse" JSONB,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invoice_extraction_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable: invoice_drafts
CREATE TABLE IF NOT EXISTS "invoice_drafts" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "invoiceFileId" TEXT NOT NULL,
    "extractionJobId" TEXT,
    "invoiceType" "InvoiceType",
    "direction" "InvoiceDirection",
    "invoiceCode" TEXT,
    "invoiceNo" TEXT,
    "issueDate" TIMESTAMP(3),
    "buyerName" TEXT,
    "buyerTaxId" TEXT,
    "sellerName" TEXT,
    "sellerTaxId" TEXT,
    "amountWithoutTax" NUMERIC(12,2),
    "taxAmount" NUMERIC(12,2),
    "totalAmount" NUMERIC(12,2),
    "itemsJson" JSONB,
    "warningsJson" JSONB,
    "duplicateStatus" "InvoiceDuplicateStatus" NOT NULL DEFAULT 'NONE',
    "titleMatchStatus" TEXT,
    "status" "InvoiceDraftStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "confirmedInvoiceId" TEXT,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invoice_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndexes
CREATE INDEX IF NOT EXISTS "invoice_files_workspaceId_uploadedAt_idx" ON "invoice_files"("workspaceId", "uploadedAt");
CREATE INDEX IF NOT EXISTS "invoice_files_workspaceId_checksum_idx" ON "invoice_files"("workspaceId", "checksum");
CREATE INDEX IF NOT EXISTS "invoice_extraction_jobs_workspaceId_status_idx" ON "invoice_extraction_jobs"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "invoice_extraction_jobs_invoiceFileId_idx" ON "invoice_extraction_jobs"("invoiceFileId");
CREATE INDEX IF NOT EXISTS "invoice_drafts_workspaceId_status_idx" ON "invoice_drafts"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "invoice_drafts_invoiceFileId_idx" ON "invoice_drafts"("invoiceFileId");
CREATE INDEX IF NOT EXISTS "invoice_drafts_confirmedById_idx" ON "invoice_drafts"("confirmedById");
CREATE UNIQUE INDEX IF NOT EXISTS "invoice_drafts_extractionJobId_key" ON "invoice_drafts"("extractionJobId");
CREATE UNIQUE INDEX IF NOT EXISTS "invoice_drafts_confirmedInvoiceId_key" ON "invoice_drafts"("confirmedInvoiceId");

-- AddForeignKeys
DO $$ BEGIN
    ALTER TABLE "invoice_files" ADD CONSTRAINT "invoice_files_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "invoice_files" ADD CONSTRAINT "invoice_files_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "invoice_extraction_jobs" ADD CONSTRAINT "invoice_extraction_jobs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "invoice_extraction_jobs" ADD CONSTRAINT "invoice_extraction_jobs_invoiceFileId_fkey" FOREIGN KEY ("invoiceFileId") REFERENCES "invoice_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "invoice_drafts" ADD CONSTRAINT "invoice_drafts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "invoice_drafts" ADD CONSTRAINT "invoice_drafts_invoiceFileId_fkey" FOREIGN KEY ("invoiceFileId") REFERENCES "invoice_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "invoice_drafts" ADD CONSTRAINT "invoice_drafts_extractionJobId_fkey" FOREIGN KEY ("extractionJobId") REFERENCES "invoice_extraction_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "invoice_drafts" ADD CONSTRAINT "invoice_drafts_confirmedInvoiceId_fkey" FOREIGN KEY ("confirmedInvoiceId") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
    ALTER TABLE "invoice_drafts" ADD CONSTRAINT "invoice_drafts_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
