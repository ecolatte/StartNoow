CREATE TABLE IF NOT EXISTS "workspace_ai_connections" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "protocol" TEXT,
    "baseUrl" TEXT,
    "authMode" TEXT,
    "secretBindingMode" TEXT,
    "usageScope" TEXT,
    "sourceType" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "capabilities" JSONB,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "workspace_ai_connections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "local_access_tokens" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "employeeId" TEXT,
    "label" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "tokenHash" TEXT NOT NULL,
    "scopes" TEXT[] NOT NULL,
    "pickupSource" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "local_access_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "runtime_profiles" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "usageType" TEXT NOT NULL DEFAULT 'EXECUTION',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "executionPlane" TEXT NOT NULL,
    "hostType" TEXT NOT NULL,
    "adapterType" TEXT NOT NULL,
    "localCodingDriver" TEXT,
    "dispatchMode" TEXT,
    "readinessMode" TEXT,
    "compatibilityTier" TEXT,
    "supportedLocalClients" JSONB,
    "connectionId" TEXT,
    "aiModelId" TEXT,
    "externalModelId" TEXT,
    "modelProvider" TEXT,
    "protocol" TEXT,
    "reasoningProfile" TEXT,
    "effortLevel" TEXT,
    "temperature" DOUBLE PRECISION,
    "maxOutputTokens" INTEGER,
    "permissionPreset" TEXT,
    "capabilityPolicyId" TEXT,
    "preflightPolicy" JSONB,
    "maxTurns" INTEGER,
    "timeoutMs" INTEGER,
    "retryPolicy" JSONB,
    "parallelismPolicy" JSONB,
    "contextPolicy" JSONB,
    "compactionPolicy" JSONB,
    "memoryPolicy" JSONB,
    "skillPolicy" JSONB,
    "defaultSkillBindings" JSONB,
    "skillSelectionMode" TEXT,
    "instructionPolicy" JSONB,
    "projectRulesPolicy" JSONB,
    "runtimeHooksPolicy" JSONB,
    "completionPolicy" JSONB,
    "summaryPolicy" JSONB,
    "artifactPolicy" JSONB,
    "runtimeOptions" JSONB,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "runtime_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ai_employees" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roleTitle" TEXT,
    "description" TEXT,
    "persona" JSONB,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "defaultRuntimeProfileId" TEXT,
    "defaultSummaryProfileId" TEXT,
    "defaultPermissionPreset" TEXT,
    "defaultSkillBindings" JSONB,
    "completionPolicy" JSONB,
    "summaryPolicy" JSONB,
    "maxConcurrency" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_employees_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "repositories" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT,
    "ownerName" TEXT,
    "remoteUrl" TEXT,
    "defaultBranch" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "repositoryPathHint" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "repositories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "project_repository_bindings" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "branchPattern" TEXT,
    "defaultBranch" TEXT,
    "workingDirectoryHint" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_repository_bindings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "repository_document_sync_bindings" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "syncPath" TEXT,
    "syncMode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "conflictState" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "repository_document_sync_bindings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "execution_threads" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "taskId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "targetRepositoryId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "continuityStrategy" TEXT NOT NULL DEFAULT 'REBUILD_FROM_MEMORY',
    "currentRuntimeProfileId" TEXT,
    "lastRunId" TEXT,
    "lastAttemptId" TEXT,
    "lastRuntimeEngine" TEXT,
    "lastRuntimeSessionRef" TEXT,
    "lastSummarizedAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMP(3),
    CONSTRAINT "execution_threads_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "task_execution_memory" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "executionThreadId" TEXT,
    "summary" TEXT,
    "memoryPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "task_execution_memory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "agent_runs" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "taskId" TEXT NOT NULL,
    "executionThreadId" TEXT,
    "employeeId" TEXT NOT NULL,
    "repositoryId" TEXT,
    "runtimeProfileId" TEXT,
    "triggerType" TEXT NOT NULL,
    "goal" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "currentStage" TEXT,
    "currentAttemptId" TEXT,
    "currentAttemptNo" INTEGER,
    "blockerCode" TEXT,
    "blockerSummary" TEXT,
    "summary" TEXT,
    "latestCompletionDecision" TEXT,
    "latestOutcomeStatus" TEXT,
    "deliveryMode" TEXT,
    "deliveryStatus" TEXT NOT NULL DEFAULT 'NONE',
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "canceledAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "run_attempts" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "executionThreadId" TEXT,
    "attemptNo" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "envelopeVersion" TEXT,
    "compiledFromTaskVersion" TEXT,
    "compiledFromThreadVersion" TEXT,
    "compiledFromProfileVersion" TEXT,
    "compiledFromCommentIds" JSONB,
    "compiledAt" TIMESTAMP(3),
    "idempotencyKey" TEXT,
    "compiledEnvelopePayload" JSONB,
    "hostType" TEXT,
    "adapterType" TEXT,
    "localCodingDriver" TEXT,
    "dispatchMode" TEXT,
    "pickupSource" TEXT,
    "pickupClientId" TEXT,
    "pickupClientVersion" TEXT,
    "pickupClientSnapshot" JSONB,
    "leaseStatus" TEXT,
    "pickupLeaseVersion" INTEGER DEFAULT 0,
    "leaseAcquiredAt" TIMESTAMP(3),
    "leaseExpiresAt" TIMESTAMP(3),
    "lastHeartbeatAt" TIMESTAMP(3),
    "bundleSequence" INTEGER DEFAULT 0,
    "hostExecutionRef" TEXT,
    "runtimeSessionRef" TEXT,
    "retryReason" TEXT,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "abandonedAt" TIMESTAMP(3),
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "run_attempts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "agent_run_skill_snapshots" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "skillDefinitionId" TEXT NOT NULL,
    "skillVersionId" TEXT NOT NULL,
    "resolvedConfig" JSONB,
    "contentHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_run_skill_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "run_preflight_checks" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT,
    "severity" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requirementPayload" JSONB,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByUserId" TEXT,
    "resolutionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "run_preflight_checks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "run_event_batches" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "source" TEXT,
    "eventCount" INTEGER NOT NULL,
    "firstSequence" INTEGER,
    "lastSequence" INTEGER,
    "payload" JSONB NOT NULL,
    "projectorVersion" TEXT,
    "projectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "run_event_batches_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "agent_run_artifacts" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT,
    "content" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agent_run_artifacts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "completion_judgments" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "outcomeStatus" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION,
    "reason" TEXT,
    "suggestedNextAction" TEXT,
    "artifactsComplete" BOOLEAN,
    "evidence" JSONB,
    "remainingWork" JSONB,
    "risks" JSONB,
    "summary" TEXT,
    "judgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "completion_judgments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "sub_agent_runs" (
    "id" TEXT NOT NULL,
    "parentRunId" TEXT NOT NULL,
    "parentAttemptId" TEXT NOT NULL,
    "sessionId" TEXT,
    "role" TEXT,
    "goal" TEXT,
    "status" TEXT NOT NULL,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sub_agent_runs_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "assignedAiEmployeeId" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "targetRepositoryId" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "runtimeProfileOverrideId" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "permissionPreset" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "lastRunId" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "executionSummary" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "executionState" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "executionBlockerCode" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "latestOutcomeStatus" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ai_employees_workspaceId_code_key"
    ON "ai_employees"("workspaceId", "code");
CREATE INDEX IF NOT EXISTS "ai_employees_workspaceId_status_idx"
    ON "ai_employees"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "ai_employees_defaultRuntimeProfileId_idx"
    ON "ai_employees"("defaultRuntimeProfileId");

CREATE UNIQUE INDEX IF NOT EXISTS "workspace_ai_connections_workspaceId_slug_key"
    ON "workspace_ai_connections"("workspaceId", "slug");
CREATE INDEX IF NOT EXISTS "workspace_ai_connections_workspaceId_status_idx"
    ON "workspace_ai_connections"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "workspace_ai_connections_provider_idx"
    ON "workspace_ai_connections"("provider");

CREATE UNIQUE INDEX IF NOT EXISTS "local_access_tokens_tokenHash_key"
    ON "local_access_tokens"("tokenHash");
CREATE INDEX IF NOT EXISTS "local_access_tokens_workspaceId_status_idx"
    ON "local_access_tokens"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "local_access_tokens_employeeId_status_idx"
    ON "local_access_tokens"("employeeId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "runtime_profiles_workspaceId_code_key"
    ON "runtime_profiles"("workspaceId", "code");
CREATE INDEX IF NOT EXISTS "runtime_profiles_workspaceId_status_idx"
    ON "runtime_profiles"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "runtime_profiles_connectionId_idx"
    ON "runtime_profiles"("connectionId");
CREATE INDEX IF NOT EXISTS "runtime_profiles_aiModelId_idx"
    ON "runtime_profiles"("aiModelId");

CREATE UNIQUE INDEX IF NOT EXISTS "repositories_workspaceId_provider_name_key"
    ON "repositories"("workspaceId", "provider", "name");
CREATE INDEX IF NOT EXISTS "repositories_workspaceId_status_idx"
    ON "repositories"("workspaceId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "project_repository_bindings_projectId_repositoryId_key"
    ON "project_repository_bindings"("projectId", "repositoryId");
CREATE INDEX IF NOT EXISTS "project_repository_bindings_workspaceId_status_idx"
    ON "project_repository_bindings"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "project_repository_bindings_repositoryId_status_idx"
    ON "project_repository_bindings"("repositoryId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "repository_document_sync_bindings_repositoryId_documentId_key"
    ON "repository_document_sync_bindings"("repositoryId", "documentId");
CREATE INDEX IF NOT EXISTS "repository_document_sync_bindings_workspaceId_status_idx"
    ON "repository_document_sync_bindings"("workspaceId", "status");

CREATE INDEX IF NOT EXISTS "execution_threads_taskId_status_idx"
    ON "execution_threads"("taskId", "status");
CREATE INDEX IF NOT EXISTS "execution_threads_workspaceId_status_idx"
    ON "execution_threads"("workspaceId", "status");
CREATE INDEX IF NOT EXISTS "execution_threads_employeeId_status_idx"
    ON "execution_threads"("employeeId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "task_execution_memory_taskId_key"
    ON "task_execution_memory"("taskId");
CREATE INDEX IF NOT EXISTS "task_execution_memory_executionThreadId_idx"
    ON "task_execution_memory"("executionThreadId");

CREATE INDEX IF NOT EXISTS "agent_runs_taskId_createdAt_idx"
    ON "agent_runs"("taskId", "createdAt");
CREATE INDEX IF NOT EXISTS "agent_runs_executionThreadId_createdAt_idx"
    ON "agent_runs"("executionThreadId", "createdAt");
CREATE INDEX IF NOT EXISTS "agent_runs_employeeId_status_createdAt_idx"
    ON "agent_runs"("employeeId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "agent_runs_workspaceId_status_createdAt_idx"
    ON "agent_runs"("workspaceId", "status", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "run_attempts_runId_attemptNo_key"
    ON "run_attempts"("runId", "attemptNo");
CREATE INDEX IF NOT EXISTS "run_attempts_runId_status_createdAt_idx"
    ON "run_attempts"("runId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "run_attempts_leaseStatus_leaseExpiresAt_idx"
    ON "run_attempts"("leaseStatus", "leaseExpiresAt");

CREATE INDEX IF NOT EXISTS "agent_run_skill_snapshots_attemptId_createdAt_idx"
    ON "agent_run_skill_snapshots"("attemptId", "createdAt");
CREATE INDEX IF NOT EXISTS "agent_run_skill_snapshots_runId_createdAt_idx"
    ON "agent_run_skill_snapshots"("runId", "createdAt");

CREATE INDEX IF NOT EXISTS "run_preflight_checks_attemptId_status_idx"
    ON "run_preflight_checks"("attemptId", "status");
CREATE INDEX IF NOT EXISTS "run_preflight_checks_runId_status_idx"
    ON "run_preflight_checks"("runId", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "run_event_batches_attemptId_batchId_key"
    ON "run_event_batches"("attemptId", "batchId");
CREATE INDEX IF NOT EXISTS "run_event_batches_runId_createdAt_idx"
    ON "run_event_batches"("runId", "createdAt");
CREATE INDEX IF NOT EXISTS "run_event_batches_attemptId_createdAt_idx"
    ON "run_event_batches"("attemptId", "createdAt");

CREATE INDEX IF NOT EXISTS "agent_run_artifacts_attemptId_createdAt_idx"
    ON "agent_run_artifacts"("attemptId", "createdAt");
CREATE INDEX IF NOT EXISTS "agent_run_artifacts_runId_createdAt_idx"
    ON "agent_run_artifacts"("runId", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "completion_judgments_attemptId_key"
    ON "completion_judgments"("attemptId");
CREATE INDEX IF NOT EXISTS "completion_judgments_runId_idx"
    ON "completion_judgments"("runId");
CREATE INDEX IF NOT EXISTS "completion_judgments_taskId_judgedAt_idx"
    ON "completion_judgments"("taskId", "judgedAt");
CREATE INDEX IF NOT EXISTS "completion_judgments_outcomeStatus_judgedAt_idx"
    ON "completion_judgments"("outcomeStatus", "judgedAt");

CREATE INDEX IF NOT EXISTS "sub_agent_runs_parentAttemptId_createdAt_idx"
    ON "sub_agent_runs"("parentAttemptId", "createdAt");
CREATE INDEX IF NOT EXISTS "sub_agent_runs_parentRunId_createdAt_idx"
    ON "sub_agent_runs"("parentRunId", "createdAt");

CREATE INDEX IF NOT EXISTS "tasks_workspaceId_executionState_idx"
    ON "tasks"("workspaceId", "executionState");
CREATE INDEX IF NOT EXISTS "tasks_assignedAiEmployeeId_idx"
    ON "tasks"("assignedAiEmployeeId");
CREATE INDEX IF NOT EXISTS "tasks_targetRepositoryId_idx"
    ON "tasks"("targetRepositoryId");
CREATE INDEX IF NOT EXISTS "tasks_lastRunId_idx"
    ON "tasks"("lastRunId");

DO $$
BEGIN
    ALTER TABLE "task_execution_memory"
        ADD CONSTRAINT "task_execution_memory_executionThreadId_fkey"
        FOREIGN KEY ("executionThreadId") REFERENCES "execution_threads"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "run_attempts"
        ADD CONSTRAINT "run_attempts_runId_fkey"
        FOREIGN KEY ("runId") REFERENCES "agent_runs"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "agent_run_skill_snapshots"
        ADD CONSTRAINT "agent_run_skill_snapshots_attemptId_fkey"
        FOREIGN KEY ("attemptId") REFERENCES "run_attempts"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "run_preflight_checks"
        ADD CONSTRAINT "run_preflight_checks_attemptId_fkey"
        FOREIGN KEY ("attemptId") REFERENCES "run_attempts"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "run_event_batches"
        ADD CONSTRAINT "run_event_batches_attemptId_fkey"
        FOREIGN KEY ("attemptId") REFERENCES "run_attempts"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "agent_run_artifacts"
        ADD CONSTRAINT "agent_run_artifacts_attemptId_fkey"
        FOREIGN KEY ("attemptId") REFERENCES "run_attempts"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "completion_judgments"
        ADD CONSTRAINT "completion_judgments_attemptId_fkey"
        FOREIGN KEY ("attemptId") REFERENCES "run_attempts"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE "sub_agent_runs"
        ADD CONSTRAINT "sub_agent_runs_parentAttemptId_fkey"
        FOREIGN KEY ("parentAttemptId") REFERENCES "run_attempts"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
