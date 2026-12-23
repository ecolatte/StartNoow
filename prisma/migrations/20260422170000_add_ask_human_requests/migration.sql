-- CreateTable
CREATE TABLE "ask_human_requests" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "taskId" TEXT NOT NULL,
    "runId" TEXT,
    "attemptId" TEXT,
    "executionThreadId" TEXT,
    "employeeId" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "title" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "contextSummary" TEXT,
    "impactSummary" TEXT,
    "blockerCode" TEXT,
    "optionsPayload" JSONB,
    "recommendedOptionValue" TEXT,
    "resolutionSummary" TEXT,
    "resolutionPayload" JSONB,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ask_human_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ask_human_requests_taskId_status_createdAt_idx" ON "ask_human_requests"("taskId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ask_human_requests_runId_status_createdAt_idx" ON "ask_human_requests"("runId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ask_human_requests_workspaceId_status_createdAt_idx" ON "ask_human_requests"("workspaceId", "status", "createdAt");
