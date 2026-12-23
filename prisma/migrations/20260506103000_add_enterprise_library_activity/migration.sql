-- CreateTable
CREATE TABLE "enterprise_library_activities" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "sourceId" TEXT,
    "fileObjectId" TEXT,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "field" TEXT,
    "oldValue" TEXT,
    "newValue" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enterprise_library_activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "enterprise_library_activities_workspaceId_idx" ON "enterprise_library_activities"("workspaceId");

-- CreateIndex
CREATE INDEX "enterprise_library_activities_sourceId_idx" ON "enterprise_library_activities"("sourceId");

-- CreateIndex
CREATE INDEX "enterprise_library_activities_fileObjectId_idx" ON "enterprise_library_activities"("fileObjectId");

-- CreateIndex
CREATE INDEX "enterprise_library_activities_userId_idx" ON "enterprise_library_activities"("userId");

-- CreateIndex
CREATE INDEX "enterprise_library_activities_action_idx" ON "enterprise_library_activities"("action");

-- CreateIndex
CREATE INDEX "enterprise_library_activities_createdAt_idx" ON "enterprise_library_activities"("createdAt");

-- AddForeignKey
ALTER TABLE "enterprise_library_activities" ADD CONSTRAINT "enterprise_library_activities_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enterprise_library_activities" ADD CONSTRAINT "enterprise_library_activities_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "knowledge_sources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enterprise_library_activities" ADD CONSTRAINT "enterprise_library_activities_fileObjectId_fkey" FOREIGN KEY ("fileObjectId") REFERENCES "file_objects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enterprise_library_activities" ADD CONSTRAINT "enterprise_library_activities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
