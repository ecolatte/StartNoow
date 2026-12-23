-- Track soft-deletes cascaded from a project delete so restore can be accurate.

ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "deletedByProjectId" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "deletedByProjectId" TEXT;
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "deletedByProjectId" TEXT;

CREATE INDEX IF NOT EXISTS "tasks_deletedByProjectId_idx" ON "tasks"("deletedByProjectId");
CREATE INDEX IF NOT EXISTS "documents_deletedByProjectId_idx" ON "documents"("deletedByProjectId");
CREATE INDEX IF NOT EXISTS "transactions_deletedByProjectId_idx" ON "transactions"("deletedByProjectId");

