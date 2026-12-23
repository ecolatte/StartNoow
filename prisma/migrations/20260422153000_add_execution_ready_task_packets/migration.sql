-- CreateTable
CREATE TABLE "execution_ready_task_packets" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "taskId" TEXT NOT NULL,
    "executionThreadId" TEXT,
    "generatedByEmployeeId" TEXT NOT NULL,
    "sourceProposalId" TEXT,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "packetPayload" JSONB NOT NULL,
    "packetSummary" TEXT,
    "packetHash" TEXT,
    "generationReason" TEXT,
    "activatedAt" TIMESTAMP(3),
    "supersededAt" TIMESTAMP(3),
    "discardedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "execution_ready_task_packets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "execution_ready_task_packets_taskId_version_key" ON "execution_ready_task_packets"("taskId", "version");

-- CreateIndex
CREATE INDEX "execution_ready_task_packets_taskId_status_createdAt_idx" ON "execution_ready_task_packets"("taskId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "execution_ready_task_packets_executionThreadId_status_createdA_idx" ON "execution_ready_task_packets"("executionThreadId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "execution_ready_task_packets_workspaceId_status_createdAt_idx" ON "execution_ready_task_packets"("workspaceId", "status", "createdAt");
