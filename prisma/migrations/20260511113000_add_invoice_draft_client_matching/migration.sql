-- Add client matching state to invoice drafts so parsed drafts can surface CRM links before confirmation.
ALTER TABLE "invoice_drafts"
  ADD COLUMN IF NOT EXISTS "sellerClientId" TEXT,
  ADD COLUMN IF NOT EXISTS "buyerClientId" TEXT,
  ADD COLUMN IF NOT EXISTS "clientMatchStatus" "ClientMatchStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "clientMatchData" JSONB;

CREATE INDEX IF NOT EXISTS "invoice_drafts_clientMatchStatus_idx" ON "invoice_drafts"("clientMatchStatus");
CREATE INDEX IF NOT EXISTS "invoice_drafts_sellerClientId_idx" ON "invoice_drafts"("sellerClientId");
CREATE INDEX IF NOT EXISTS "invoice_drafts_buyerClientId_idx" ON "invoice_drafts"("buyerClientId");

DO $$ BEGIN
  ALTER TABLE "invoice_drafts" ADD CONSTRAINT "invoice_drafts_sellerClientId_fkey" FOREIGN KEY ("sellerClientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "invoice_drafts" ADD CONSTRAINT "invoice_drafts_buyerClientId_fkey" FOREIGN KEY ("buyerClientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
