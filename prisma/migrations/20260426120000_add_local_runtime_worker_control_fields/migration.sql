ALTER TABLE "local_runtime_workers"
ADD COLUMN "policyRevision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "pausedAt" TIMESTAMP(3),
ADD COLUMN "pauseReason" TEXT,
ADD COLUMN "pauseMode" TEXT,
ADD COLUMN "pauseRequestedById" TEXT,
ADD COLUMN "drainedAt" TIMESTAMP(3),
ADD COLUMN "drainReason" TEXT,
ADD COLUMN "drainRequestedById" TEXT;
