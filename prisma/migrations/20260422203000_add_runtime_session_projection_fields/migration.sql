ALTER TABLE "run_attempts"
ADD COLUMN IF NOT EXISTS "runtimeLogicalSessionId" TEXT;

ALTER TABLE "run_attempts"
ADD COLUMN IF NOT EXISTS "runtimeSessionResumable" BOOLEAN;

ALTER TABLE "run_attempts"
ADD COLUMN IF NOT EXISTS "runtimeResumeTokenPresent" BOOLEAN;
