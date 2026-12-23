-- Bootstrap missing admin_users table for clean replay
CREATE TABLE IF NOT EXISTS "admin_users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT,
    "avatarUrl" TEXT,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastLoginAt" TIMESTAMP(3),

    CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_users_email_key" ON "admin_users"("email");

-- CreateTable
CREATE TABLE IF NOT EXISTS "user_feedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "content" TEXT NOT NULL,
    "contactEmail" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "source" TEXT NOT NULL DEFAULT 'HELP_PAGE',
    "userNameSnapshot" TEXT,
    "userEmailSnapshot" TEXT,
    "workspaceNameSnapshot" TEXT,
    "adminReply" TEXT,
    "processedAt" TIMESTAMP(3),
    "processedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_feedback_userId_createdAt_idx" ON "user_feedback"("userId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_feedback_workspaceId_createdAt_idx" ON "user_feedback"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_feedback_status_createdAt_idx" ON "user_feedback"("status", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_feedback_category_createdAt_idx" ON "user_feedback"("category", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_feedback_processedBy_idx" ON "user_feedback"("processedBy");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'user_feedback_userId_fkey'
    ) THEN
        ALTER TABLE "user_feedback"
        ADD CONSTRAINT "user_feedback_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'user_feedback_workspaceId_fkey'
    ) THEN
        ALTER TABLE "user_feedback"
        ADD CONSTRAINT "user_feedback_workspaceId_fkey"
        FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'user_feedback_processedBy_fkey'
    ) THEN
        ALTER TABLE "user_feedback"
        ADD CONSTRAINT "user_feedback_processedBy_fkey"
        FOREIGN KEY ("processedBy") REFERENCES "admin_users"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
