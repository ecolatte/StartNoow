-- CreateTable
CREATE TABLE "project_blueprints" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL,
    "summary" TEXT,
    "payload" JSONB NOT NULL,
    "createdById" TEXT,
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_blueprints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_structure_change_sets" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "blueprintId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "summary" TEXT,
    "changePayload" JSONB NOT NULL,
    "createdById" TEXT,
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_structure_change_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_manager_memories" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "phaseId" TEXT,
    "taskId" TEXT,
    "scopeType" TEXT NOT NULL,
    "scopeRefId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "summary" TEXT,
    "memoryPayload" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_manager_memories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_manager_action_logs" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "blueprintId" TEXT,
    "proposalId" TEXT,
    "employeeId" TEXT,
    "actionType" TEXT NOT NULL,
    "actionStatus" TEXT NOT NULL DEFAULT 'COMPLETED',
    "summary" TEXT,
    "actionPayload" JSONB,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_manager_action_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_engineering_task_proposals" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "phaseId" TEXT,
    "sourceTaskId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "title" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "targetEmployeeId" TEXT NOT NULL,
    "summary" TEXT,
    "proposalPayload" JSONB NOT NULL,
    "createdById" TEXT,
    "confirmedByUserId" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "appliedTaskId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_engineering_task_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_blueprints_projectId_version_key" ON "project_blueprints"("projectId", "version");

-- CreateIndex
CREATE INDEX "project_blueprints_workspaceId_status_createdAt_idx" ON "project_blueprints"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "project_blueprints_projectId_status_createdAt_idx" ON "project_blueprints"("projectId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "project_structure_change_sets_projectId_status_createdAt_idx" ON "project_structure_change_sets"("projectId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "project_structure_change_sets_workspaceId_status_createdAt_idx" ON "project_structure_change_sets"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "project_structure_change_sets_blueprintId_status_createdAt_i_idx" ON "project_structure_change_sets"("blueprintId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "project_manager_memories_workspaceId_scopeType_scopeRefId_cre_idx" ON "project_manager_memories"("workspaceId", "scopeType", "scopeRefId", "createdAt");

-- CreateIndex
CREATE INDEX "project_manager_memories_projectId_status_createdAt_idx" ON "project_manager_memories"("projectId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "project_manager_memories_taskId_status_createdAt_idx" ON "project_manager_memories"("taskId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "project_manager_action_logs_workspaceId_actionType_createdAt_idx" ON "project_manager_action_logs"("workspaceId", "actionType", "createdAt");

-- CreateIndex
CREATE INDEX "project_manager_action_logs_projectId_createdAt_idx" ON "project_manager_action_logs"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "project_manager_action_logs_proposalId_createdAt_idx" ON "project_manager_action_logs"("proposalId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_engineering_task_proposals_workspaceId_status_createdAt_idx" ON "ai_engineering_task_proposals"("workspaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ai_engineering_task_proposals_projectId_status_createdAt_idx" ON "ai_engineering_task_proposals"("projectId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ai_engineering_task_proposals_targetEmployeeId_status_createdAt_idx" ON "ai_engineering_task_proposals"("targetEmployeeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ai_engineering_task_proposals_appliedTaskId_idx" ON "ai_engineering_task_proposals"("appliedTaskId");
