ALTER TABLE "execution_threads"
ADD COLUMN IF NOT EXISTS "lastRuntimeLogicalSessionId" TEXT;

ALTER TABLE "execution_threads"
ADD COLUMN IF NOT EXISTS "lastRuntimeSessionResumable" BOOLEAN;

ALTER TABLE "execution_threads"
ADD COLUMN IF NOT EXISTS "lastRuntimeResumeTokenPresent" BOOLEAN;
