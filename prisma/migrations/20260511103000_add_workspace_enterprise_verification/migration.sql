-- Add workspace enterprise verification state and audit records.
CREATE TYPE "EnterpriseVerificationStatus" AS ENUM ('UNVERIFIED', 'VERIFIED', 'DISPUTED');

ALTER TABLE "workspaces"
  ADD COLUMN IF NOT EXISTS "enterpriseVerificationStatus" "EnterpriseVerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS "enterpriseVerifiedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "workspace_enterprise_verifications" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "submittedById" TEXT NOT NULL,
  "licenseFileUrl" TEXT NOT NULL,
  "licenseFileKey" TEXT,
  "ocrName" TEXT,
  "ocrTaxId" TEXT,
  "ocrRawResponse" JSONB,
  "status" "EnterpriseVerificationStatus" NOT NULL DEFAULT 'VERIFIED',
  "objectionReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "workspace_enterprise_verifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "workspace_enterprise_verifications_workspaceId_createdAt_idx"
  ON "workspace_enterprise_verifications"("workspaceId", "createdAt");

CREATE INDEX IF NOT EXISTS "workspace_enterprise_verifications_submittedById_idx"
  ON "workspace_enterprise_verifications"("submittedById");

ALTER TABLE "workspace_enterprise_verifications"
  ADD CONSTRAINT "workspace_enterprise_verifications_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "workspace_enterprise_verifications"
  ADD CONSTRAINT "workspace_enterprise_verifications_submittedById_fkey"
  FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
