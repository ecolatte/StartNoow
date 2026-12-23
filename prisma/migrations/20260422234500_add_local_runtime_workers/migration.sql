-- CreateTable
CREATE TABLE "local_runtime_workers" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "employeeId" TEXT,
    "localAccessTokenId" TEXT,
    "pickupSource" TEXT,
    "tool" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientVersion" TEXT NOT NULL,
    "skillVersion" TEXT,
    "hostLabel" TEXT,
    "os" TEXT,
    "status" TEXT NOT NULL DEFAULT 'STARTING',
    "lastSummary" TEXT,
    "currentRunId" TEXT,
    "currentAttemptId" TEXT,
    "lastHeartbeatAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "lastStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastStoppedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "local_runtime_workers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "local_runtime_workers_workspaceId_clientId_key" ON "local_runtime_workers"("workspaceId", "clientId");

-- CreateIndex
CREATE INDEX "local_runtime_workers_workspaceId_status_idx" ON "local_runtime_workers"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "local_runtime_workers_workspaceId_lastHeartbeatAt_idx" ON "local_runtime_workers"("workspaceId", "lastHeartbeatAt");

-- CreateIndex
CREATE INDEX "local_runtime_workers_employeeId_status_idx" ON "local_runtime_workers"("employeeId", "status");
