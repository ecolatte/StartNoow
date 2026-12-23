-- Add workspace-level tax ID for invoice title matching.
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "taxId" TEXT;
