-- Add invoice extraction quality metrics and invoice event audit trail.
DO $$ BEGIN
  CREATE TYPE "InvoiceEventType" AS ENUM (
    'UPLOADED',
    'EXTRACTION_SUCCEEDED',
    'EXTRACTION_FAILED',
    'DRAFT_CREATED',
    'DRAFT_CONFIRMED',
    'DRAFT_REJECTED',
    'CLIENT_MATCHED',
    'PROJECT_BOUND',
    'FINANCIAL_RECORD_CREATED'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

ALTER TABLE "invoice_extraction_jobs"
  ADD COLUMN IF NOT EXISTS "primaryProvider" TEXT,
  ADD COLUMN IF NOT EXISTS "fallbackProvider" TEXT,
  ADD COLUMN IF NOT EXISTS "fallbackTriggered" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "fallbackReason" TEXT,
  ADD COLUMN IF NOT EXISTS "durationMs" INTEGER,
  ADD COLUMN IF NOT EXISTS "fieldCompleteness" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "qualityScore" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "fieldSources" JSONB;

CREATE INDEX IF NOT EXISTS "invoice_extraction_jobs_workspaceId_provider_idx"
  ON "invoice_extraction_jobs"("workspaceId", "provider");

CREATE TABLE IF NOT EXISTS "invoice_events" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "invoiceFileId" TEXT,
  "extractionJobId" TEXT,
  "invoiceDraftId" TEXT,
  "invoiceId" TEXT,
  "actorId" TEXT,
  "eventType" "InvoiceEventType" NOT NULL,
  "provider" TEXT,
  "sourceType" TEXT,
  "summary" TEXT NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "invoice_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "invoice_events_workspaceId_createdAt_idx"
  ON "invoice_events"("workspaceId", "createdAt");
CREATE INDEX IF NOT EXISTS "invoice_events_workspaceId_eventType_idx"
  ON "invoice_events"("workspaceId", "eventType");
CREATE INDEX IF NOT EXISTS "invoice_events_invoiceFileId_idx"
  ON "invoice_events"("invoiceFileId");
CREATE INDEX IF NOT EXISTS "invoice_events_extractionJobId_idx"
  ON "invoice_events"("extractionJobId");
CREATE INDEX IF NOT EXISTS "invoice_events_invoiceDraftId_idx"
  ON "invoice_events"("invoiceDraftId");
CREATE INDEX IF NOT EXISTS "invoice_events_invoiceId_idx"
  ON "invoice_events"("invoiceId");
CREATE INDEX IF NOT EXISTS "invoice_events_actorId_idx"
  ON "invoice_events"("actorId");

DO $$ BEGIN
  ALTER TABLE "invoice_events"
    ADD CONSTRAINT "invoice_events_workspaceId_fkey"
    FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "invoice_events"
    ADD CONSTRAINT "invoice_events_invoiceFileId_fkey"
    FOREIGN KEY ("invoiceFileId") REFERENCES "invoice_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "invoice_events"
    ADD CONSTRAINT "invoice_events_extractionJobId_fkey"
    FOREIGN KEY ("extractionJobId") REFERENCES "invoice_extraction_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "invoice_events"
    ADD CONSTRAINT "invoice_events_invoiceDraftId_fkey"
    FOREIGN KEY ("invoiceDraftId") REFERENCES "invoice_drafts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "invoice_events"
    ADD CONSTRAINT "invoice_events_invoiceId_fkey"
    FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "invoice_events"
    ADD CONSTRAINT "invoice_events_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
