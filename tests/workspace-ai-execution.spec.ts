import { requiredEnv } from './env'
import { expect, test, type Page } from '@playwright/test'
import { Prisma, PrismaClient } from '@prisma/client'
import { encode } from 'next-auth/jwt'

const BASE_PATH = '/dashboard?view=my-tasks'
const APP_ORIGIN = requiredEnv('PLAYWRIGHT_BASE_URL')
const USER_EMAIL = requiredEnv('E2E_EMAIL')
const AI_EXECUTION_LABEL = 'AI控制台'

const databaseUrl = requiredEnv('E2E_DATABASE_URL')
const authSecret = requiredEnv('E2E_AUTH_SECRET')

const prisma = new PrismaClient({
    datasources: {
        db: {
            url: databaseUrl,
        },
    },
})

type WorkspaceAiExecutionFixture = {
    workspaceId: string
    projectAlphaId: string
    projectBetaId: string
    projectAlphaName: string
    projectBetaName: string
    repoAlphaId: string
    repoBetaId: string
    repoAlphaName: string
    repoBetaName: string
    employeeDevId: string
    employeeOpsId: string
    employeeDevName: string
    employeeOpsName: string
    devWorkerId: string
    opsWorkerId: string
    waitingTaskId: string
    activeTaskId: string
    blockedTaskId: string
    completedTaskId: string
    waitingRunId: string
    activeRunId: string
    blockedRunId: string
    completedRunId: string
    previousCompletedTaskRunId: string
    completedAttemptId: string
    completedSummaryArtifactId: string
    completedBranchArtifactId: string
    completedPatchArtifactId: string
    completedTestResultArtifactId: string
    blockedAskHumanRequestId: string
    blockedAskHumanActionLogId: string
    waitingTaskTitle: string
    activeTaskTitle: string
    blockedTaskTitle: string
    completedTaskTitle: string
    userId: string
}

async function loginIfNeeded(page: Page) {
    const user = await prisma.user.findUnique({
        where: { email: USER_EMAIL },
        select: {
            id: true,
            email: true,
            name: true,
            avatarUrl: true,
            plan: true,
            onboardingCompleted: true,
            systemRole: true,
            defaultWorkspaceId: true,
        },
    })

    if (!user) {
        throw new Error(`Seed user ${USER_EMAIL} not found`)
    }

    const workspaceId = await resolveWorkspaceId(user.id, user.defaultWorkspaceId)

    const sessionToken = await encode({
        secret: authSecret,
        salt: 'authjs.session-token',
        token: {
            sub: user.id,
            id: user.id,
            email: user.email,
            name: user.name,
            picture: user.avatarUrl,
            plan: user.plan,
            onboardingCompleted: user.onboardingCompleted,
            systemRole: user.systemRole,
        },
    })

    await page.context().addCookies([
        {
            name: 'authjs.session-token',
            value: sessionToken,
            url: APP_ORIGIN,
            httpOnly: true,
            sameSite: 'Lax',
        },
    ])

    await page.goto(`${BASE_PATH}&id=${workspaceId}`, { waitUntil: 'domcontentloaded' })
    await page.waitForURL(/\/dashboard/)
}

async function selectFilterOption(page: Page, testId: string, label: string) {
    await page.getByTestId(testId).click()
    await page.getByRole('option', { name: label, exact: true }).click()
}

async function resolveWorkspaceId(userId: string, defaultWorkspaceId: string | null): Promise<string> {
    if (defaultWorkspaceId) {
        return defaultWorkspaceId
    }

    const ownedWorkspace = await prisma.workspace.findFirst({
        where: { ownerId: userId },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
    })
    if (ownedWorkspace) {
        return ownedWorkspace.id
    }

    const membership = await prisma.workspaceMember.findFirst({
        where: { userId },
        select: { workspaceId: true },
        orderBy: { joinedAt: 'asc' },
    })
    if (membership) {
        return membership.workspaceId
    }

    throw new Error(`No workspace available for ${USER_EMAIL}`)
}

async function ensureRuntimeAiExecutionTables() {
    async function ensureRunAttemptColumns() {
        for (const statement of [
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3)',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "pickupLeaseVersion" INTEGER DEFAULT 0',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "envelopeVersion" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "compiledFromTaskVersion" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "compiledFromThreadVersion" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "compiledFromProfileVersion" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "compiledFromCommentIds" JSONB',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "compiledAt" TIMESTAMP(3)',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "compiledEnvelopePayload" JSONB',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "hostType" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "adapterType" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "localCodingDriver" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "dispatchMode" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "pickupSource" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "pickupClientId" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "pickupClientVersion" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "pickupClientSnapshot" JSONB',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "leaseStatus" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "leaseAcquiredAt" TIMESTAMP(3)',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "leaseExpiresAt" TIMESTAMP(3)',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "lastHeartbeatAt" TIMESTAMP(3)',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "bundleSequence" INTEGER DEFAULT 0',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "hostExecutionRef" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "runtimeSessionRef" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "runtimeLogicalSessionId" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "runtimeSessionResumable" BOOLEAN',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "runtimeResumeTokenPresent" BOOLEAN',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "retryReason" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "errorMessage" TEXT',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP(3)',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "failedAt" TIMESTAMP(3)',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "abandonedAt" TIMESTAMP(3)',
            'ALTER TABLE "run_attempts" ADD COLUMN IF NOT EXISTS "canceledAt" TIMESTAMP(3)',
        ]) {
            await prisma.$executeRawUnsafe(statement)
        }
    }

    async function ensureExecutionThreadColumns() {
        await prisma.$executeRawUnsafe(`
            CREATE TABLE IF NOT EXISTS "execution_threads" (
                "id" TEXT PRIMARY KEY,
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
                "lastRuntimeLogicalSessionId" TEXT,
                "lastRuntimeSessionResumable" BOOLEAN,
                "lastRuntimeResumeTokenPresent" BOOLEAN,
                "lastSummarizedAt" TIMESTAMP(3),
                "createdByUserId" TEXT,
                "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
                "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
                "archivedAt" TIMESTAMP(3)
            )
        `)

        for (const statement of [
            'ALTER TABLE "execution_threads" ADD COLUMN IF NOT EXISTS "lastRuntimeLogicalSessionId" TEXT',
            'ALTER TABLE "execution_threads" ADD COLUMN IF NOT EXISTS "lastRuntimeSessionResumable" BOOLEAN',
            'ALTER TABLE "execution_threads" ADD COLUMN IF NOT EXISTS "lastRuntimeResumeTokenPresent" BOOLEAN',
        ]) {
            await prisma.$executeRawUnsafe(statement)
        }
    }

    await prisma.$executeRawUnsafe(`
        ALTER TABLE "tasks"
        ADD COLUMN IF NOT EXISTS "assignedAiEmployeeId" TEXT,
        ADD COLUMN IF NOT EXISTS "targetRepositoryId" TEXT,
        ADD COLUMN IF NOT EXISTS "runtimeProfileOverrideId" TEXT,
        ADD COLUMN IF NOT EXISTS "permissionPreset" TEXT,
        ADD COLUMN IF NOT EXISTS "lastRunId" TEXT,
        ADD COLUMN IF NOT EXISTS "executionSummary" TEXT,
        ADD COLUMN IF NOT EXISTS "executionState" TEXT,
        ADD COLUMN IF NOT EXISTS "executionBlockerCode" TEXT,
        ADD COLUMN IF NOT EXISTS "latestOutcomeStatus" TEXT
    `)

    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ai_employees" (
            "id" TEXT PRIMARY KEY,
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
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "ai_employees_workspaceId_code_key"
        ON "ai_employees"("workspaceId", "code")
    `)

    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "repositories" (
            "id" TEXT PRIMARY KEY,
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
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "repositories_workspaceId_provider_name_key"
        ON "repositories"("workspaceId", "provider", "name")
    `)

    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "agent_runs" (
            "id" TEXT PRIMARY KEY,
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
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)

    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "run_attempts" (
            "id" TEXT PRIMARY KEY,
            "runId" TEXT NOT NULL,
            "executionThreadId" TEXT,
            "attemptNo" INTEGER NOT NULL,
            "status" TEXT NOT NULL DEFAULT 'CREATED',
            "completedAt" TIMESTAMP(3),
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "run_attempts_runId_attemptNo_key"
        ON "run_attempts"("runId", "attemptNo")
    `)
    await ensureRunAttemptColumns()
    await ensureExecutionThreadColumns()

    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "agent_run_artifacts" (
            "id" TEXT PRIMARY KEY,
            "runId" TEXT NOT NULL,
            "attemptId" TEXT NOT NULL,
            "type" TEXT NOT NULL,
            "title" TEXT,
            "content" TEXT,
            "metadata" JSONB,
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "run_preflight_checks" (
            "id" TEXT PRIMARY KEY,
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
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "run_preflight_checks_attemptId_status_idx"
        ON "run_preflight_checks"("attemptId", "status")
    `)
    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "execution_ready_task_packets" (
            "id" TEXT PRIMARY KEY,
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
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "execution_ready_task_packets_taskId_version_key"
        ON "execution_ready_task_packets"("taskId", "version")
    `)
    await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "run_preflight_checks_runId_status_idx"
        ON "run_preflight_checks"("runId", "status")
    `)

    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ask_human_requests" (
            "id" TEXT PRIMARY KEY,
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
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ask_human_requests_taskId_status_createdAt_idx"
        ON "ask_human_requests"("taskId", "status", "createdAt")
    `)
    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "project_manager_action_logs" (
            "id" TEXT PRIMARY KEY,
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
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)
    await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "project_manager_action_logs_projectId_createdAt_idx"
        ON "project_manager_action_logs"("projectId", "createdAt")
    `)

    await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "local_runtime_workers" (
            "id" TEXT PRIMARY KEY,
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
            "policyRevision" INTEGER NOT NULL DEFAULT 1,
            "pausedAt" TIMESTAMP(3),
            "pauseReason" TEXT,
            "pauseMode" TEXT,
            "pauseRequestedById" TEXT,
            "drainedAt" TIMESTAMP(3),
            "drainReason" TEXT,
            "drainRequestedById" TEXT,
            "lastSummary" TEXT,
            "currentRunId" TEXT,
            "currentAttemptId" TEXT,
            "lastHeartbeatAt" TIMESTAMP(3) NOT NULL,
            "lastSeenAt" TIMESTAMP(3) NOT NULL,
            "lastStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "lastStoppedAt" TIMESTAMP(3),
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `)

    for (const statement of [
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "localAccessTokenId" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "policyRevision" INTEGER DEFAULT 1',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "pausedAt" TIMESTAMP(3)',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "pauseReason" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "pauseMode" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "pauseRequestedById" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "drainedAt" TIMESTAMP(3)',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "drainReason" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "drainRequestedById" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "lastSummary" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "currentRunId" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "currentAttemptId" TEXT',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "lastStoppedAt" TIMESTAMP(3)',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP',
        'ALTER TABLE "local_runtime_workers" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP',
    ]) {
        await prisma.$executeRawUnsafe(statement)
    }

    await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "local_runtime_workers_workspaceId_clientId_key"
        ON "local_runtime_workers"("workspaceId", "clientId")
    `)
}

async function cleanupWorkspaceAiExecutionFixtures() {
    await prisma.localRuntimeWorker.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_worker_' },
        },
    })
    await prisma.projectManagerActionLog.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_pm_log_' },
        },
    })
    await prisma.askHumanRequest.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_ask_' },
        },
    })
    await prisma.executionReadyTaskPacket.deleteMany({
        where: {
            OR: [
                { id: { startsWith: 'e2e_workspace_ai_exec_packet_' } },
                { taskId: { startsWith: 'e2e_workspace_ai_exec_task_' } },
            ],
        },
    })
    await prisma.agentRunArtifact.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_artifact_' },
        },
    })
    await prisma.runAttempt.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_attempt_' },
        },
    })
    await prisma.agentRun.deleteMany({
        where: {
            OR: [
                { id: { startsWith: 'e2e_workspace_ai_exec_run_' } },
                { taskId: { startsWith: 'e2e_workspace_ai_exec_task_' } },
            ],
        },
    })
    await prisma.task.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_task_' },
        },
    })
    await prisma.projectMember.deleteMany({
        where: {
            projectId: { startsWith: 'e2e_workspace_ai_exec_project_' },
        },
    })
    await prisma.project.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_project_' },
        },
    })
    await prisma.repository.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_repo_' },
        },
    })
    await prisma.aiEmployee.deleteMany({
        where: {
            id: { startsWith: 'e2e_workspace_ai_exec_employee_' },
        },
    })
}

async function seedWorkspaceAiExecutionFixture(): Promise<WorkspaceAiExecutionFixture> {
    const user = await prisma.user.findUnique({
        where: { email: USER_EMAIL },
        select: {
            id: true,
            defaultWorkspaceId: true,
        },
    })

    if (!user) {
        throw new Error(`Seed user ${USER_EMAIL} not found`)
    }


    await cleanupWorkspaceAiExecutionFixtures()

    const workspaceId = await resolveWorkspaceId(user.id, user.defaultWorkspaceId)
    const suffix = Date.now().toString(36)
    const numberBase = Date.now() % 1000000
    const finishedAt = new Date()
    const devWorkerHeartbeatAt = new Date(finishedAt.getTime() - 60 * 1000)
    const devWorkerStartedAt = new Date(finishedAt.getTime() - 45 * 60 * 1000)
    const opsWorkerHeartbeatAt = new Date(finishedAt.getTime() - 2 * 60 * 1000)
    const opsWorkerStoppedAt = new Date(finishedAt.getTime() - 2 * 60 * 1000)
    const opsWorkerPausedAt = new Date(finishedAt.getTime() - 8 * 60 * 1000)

    const projectAlphaId = `e2e_workspace_ai_exec_project_alpha_${suffix}`
    const projectBetaId = `e2e_workspace_ai_exec_project_beta_${suffix}`
    const projectAlphaName = `Runtime 看板 Alpha ${suffix}`
    const projectBetaName = `Runtime 看板 Beta ${suffix}`
    const repoAlphaId = `e2e_workspace_ai_exec_repo_alpha_${suffix}`
    const repoBetaId = `e2e_workspace_ai_exec_repo_beta_${suffix}`
    const repoAlphaName = `runtime-workspace-web-${suffix}`
    const repoBetaName = `runtime-workspace-docs-${suffix}`
    const employeeDevId = `e2e_workspace_ai_exec_employee_dev_${suffix}`
    const employeeOpsId = `e2e_workspace_ai_exec_employee_ops_${suffix}`
    const employeeDevName = 'Runtime 开发员工'
    const employeeOpsName = 'Runtime 运维员工'
    const devWorkerId = `e2e_workspace_ai_exec_worker_dev_${suffix}`
    const opsWorkerId = `e2e_workspace_ai_exec_worker_ops_${suffix}`
    const waitingTaskId = `e2e_workspace_ai_exec_task_waiting_${suffix}`
    const activeTaskId = `e2e_workspace_ai_exec_task_active_${suffix}`
    const blockedTaskId = `e2e_workspace_ai_exec_task_blocked_${suffix}`
    const completedTaskId = `e2e_workspace_ai_exec_task_completed_${suffix}`
    const waitingRunId = `e2e_workspace_ai_exec_run_waiting_${suffix}`
    const activeRunId = `e2e_workspace_ai_exec_run_active_${suffix}`
    const blockedRunId = `e2e_workspace_ai_exec_run_blocked_${suffix}`
    const completedRunId = `e2e_workspace_ai_exec_run_completed_${suffix}`
    const previousCompletedTaskRunId = `e2e_workspace_ai_exec_run_completed_prev_${suffix}`
    const completedAttemptId = `e2e_workspace_ai_exec_attempt_completed_${suffix}`
    const completedSummaryArtifactId = `e2e_workspace_ai_exec_artifact_summary_${suffix}`
    const completedBranchArtifactId = `e2e_workspace_ai_exec_artifact_branch_${suffix}`
    const completedPatchArtifactId = `e2e_workspace_ai_exec_artifact_patch_${suffix}`
    const completedTestResultArtifactId = `e2e_workspace_ai_exec_artifact_test_${suffix}`
    const blockedAskHumanRequestId = `e2e_workspace_ai_exec_ask_blocked_${suffix}`
    const blockedAskHumanActionLogId = `e2e_workspace_ai_exec_pm_log_ask_${suffix}`
    const waitingPacketId = `e2e_workspace_ai_exec_packet_waiting_${suffix}`
    const activePacketId = `e2e_workspace_ai_exec_packet_active_${suffix}`
    const blockedPacketId = `e2e_workspace_ai_exec_packet_blocked_${suffix}`
    const completedPacketId = `e2e_workspace_ai_exec_packet_completed_${suffix}`
    const waitingTaskTitle = `待领取任务-${suffix}`
    const activeTaskTitle = `进行中任务-${suffix}`
    const blockedTaskTitle = `阻塞任务-${suffix}`
    const completedTaskTitle = `完成任务-${suffix}`

    await prisma.project.createMany({
        data: [
            {
                id: projectAlphaId,
                name: projectAlphaName,
                status: 'STARTED',
                color: '#0F766E',
                workspaceId,
                ownerId: user.id,
            },
            {
                id: projectBetaId,
                name: projectBetaName,
                status: 'STARTED',
                color: '#7C3AED',
                workspaceId,
                ownerId: user.id,
            },
        ],
    })

    await prisma.projectMember.createMany({
        data: [
            {
                projectId: projectAlphaId,
                userId: user.id,
                role: 'OWNER',
            },
            {
                projectId: projectBetaId,
                userId: user.id,
                role: 'OWNER',
            },
        ],
    })

    await prisma.aiEmployee.createMany({
        data: [
            {
                id: employeeDevId,
                workspaceId,
                code: `dev-${suffix}`,
                name: employeeDevName,
                status: 'ACTIVE',
            },
            {
                id: employeeOpsId,
                workspaceId,
                code: `ops-${suffix}`,
                name: employeeOpsName,
                status: 'ACTIVE',
            },
        ],
    })

    await prisma.repository.createMany({
        data: [
            {
                id: repoAlphaId,
                workspaceId,
                provider: 'github',
                name: repoAlphaName,
                defaultBranch: 'main',
                status: 'ACTIVE',
            },
            {
                id: repoBetaId,
                workspaceId,
                provider: 'github',
                name: repoBetaName,
                defaultBranch: 'docs',
                status: 'ACTIVE',
            },
        ],
    })

    await prisma.task.createMany({
        data: [
            {
                id: waitingTaskId,
                number: numberBase,
                title: waitingTaskTitle,
                status: 'IN_PROGRESS',
                workspaceId,
                projectId: projectAlphaId,
                creatorId: user.id,
                assigneeId: user.id,
                assignedAiEmployeeId: employeeDevId,
                targetRepositoryId: repoAlphaId,
                lastRunId: waitingRunId,
                executionState: 'WAITING_LOCAL_PICKUP',
                executionSummary: '等待你在本地领取并开始执行',
            },
            {
                id: activeTaskId,
                number: numberBase + 1,
                title: activeTaskTitle,
                status: 'IN_PROGRESS',
                workspaceId,
                projectId: projectAlphaId,
                creatorId: user.id,
                assigneeId: user.id,
                assignedAiEmployeeId: employeeDevId,
                targetRepositoryId: repoAlphaId,
                lastRunId: activeRunId,
                executionState: 'PICKED_UP',
                executionSummary: '正在本地执行并整理结果',
            },
            {
                id: blockedTaskId,
                number: numberBase + 2,
                title: blockedTaskTitle,
                status: 'IN_PROGRESS',
                workspaceId,
                projectId: projectBetaId,
                creatorId: user.id,
                assigneeId: user.id,
                assignedAiEmployeeId: employeeOpsId,
                targetRepositoryId: repoBetaId,
                lastRunId: blockedRunId,
                executionState: 'BLOCKED',
                executionSummary: '本地仓库权限缺失',
                executionBlockerCode: 'MISSING_REPO_ACCESS',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
            },
            {
                id: completedTaskId,
                number: numberBase + 3,
                title: completedTaskTitle,
                status: 'IN_PROGRESS',
                workspaceId,
                projectId: projectBetaId,
                creatorId: user.id,
                assigneeId: user.id,
                assignedAiEmployeeId: employeeOpsId,
                targetRepositoryId: repoBetaId,
                lastRunId: completedRunId,
                executionState: 'COMPLETED',
                executionSummary: '补丁已交付，等待合并',
                latestOutcomeStatus: 'COMPLETED',
            },
        ],
    })

    await prisma.agentRun.createMany({
        data: [
            {
                id: waitingRunId,
                workspaceId,
                projectId: projectAlphaId,
                taskId: waitingTaskId,
                employeeId: employeeDevId,
                repositoryId: repoAlphaId,
                triggerType: 'MANUAL_RESTART',
                goal: waitingTaskTitle,
                status: 'WAITING_LOCAL_PICKUP',
                currentStage: 'PICKUP',
                currentAttemptNo: 1,
                summary: '等待你在本地领取并开始执行',
            },
            {
                id: activeRunId,
                workspaceId,
                projectId: projectAlphaId,
                taskId: activeTaskId,
                employeeId: employeeDevId,
                repositoryId: repoAlphaId,
                triggerType: 'MANUAL_RESTART',
                goal: activeTaskTitle,
                status: 'ACTIVE',
                currentStage: 'RUNNING',
                currentAttemptNo: 2,
                summary: '正在本地执行并整理结果',
            },
            {
                id: blockedRunId,
                workspaceId,
                projectId: projectBetaId,
                taskId: blockedTaskId,
                employeeId: employeeOpsId,
                repositoryId: repoBetaId,
                triggerType: 'MANUAL_RESTART',
                goal: blockedTaskTitle,
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptNo: 1,
                blockerCode: 'MISSING_REPO_ACCESS',
                blockerSummary: '本地仓库权限缺失',
                summary: '本地仓库权限缺失',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
            },
            {
                id: previousCompletedTaskRunId,
                workspaceId,
                projectId: projectBetaId,
                taskId: completedTaskId,
                employeeId: employeeOpsId,
                repositoryId: repoBetaId,
                triggerType: 'MANUAL_RESTART',
                goal: `${completedTaskTitle}-历史执行`,
                status: 'BLOCKED',
                currentStage: 'BLOCKED',
                currentAttemptNo: 1,
                blockerCode: 'MISSING_REPO_ACCESS',
                blockerSummary: '上一轮执行被仓库权限阻塞',
                summary: '上一轮执行被仓库权限阻塞',
                latestOutcomeStatus: 'BLOCKED_ENVIRONMENT',
                createdAt: new Date(finishedAt.getTime() - 60 * 60 * 1000),
            },
            {
                id: completedRunId,
                workspaceId,
                projectId: projectBetaId,
                taskId: completedTaskId,
                employeeId: employeeOpsId,
                repositoryId: repoBetaId,
                triggerType: 'MANUAL_RESTART',
                goal: completedTaskTitle,
                status: 'COMPLETED',
                currentStage: 'COMPLETED',
                currentAttemptNo: 1,
                summary: '补丁已交付，等待合并',
                latestOutcomeStatus: 'COMPLETED',
                finishedAt,
            },
        ],
    })

    await prisma.localRuntimeWorker.createMany({
        data: [
            {
                id: devWorkerId,
                workspaceId,
                employeeId: employeeDevId,
                pickupSource: 'startnoow_runtime_mcp',
                tool: 'codex',
                clientId: `e2e-dev-client-${suffix}`,
                clientVersion: 'startnoow-runtime-mcp/0.4.0',
                hostLabel: 'E2E Dev Mac',
                os: 'darwin',
                status: 'BUSY',
                policyRevision: 3,
                lastSummary: '正在执行 Runtime 执行链路验证',
                currentRunId: activeRunId,
                currentAttemptId: null,
                lastHeartbeatAt: devWorkerHeartbeatAt,
                lastSeenAt: devWorkerHeartbeatAt,
                lastStartedAt: devWorkerStartedAt,
                updatedAt: devWorkerHeartbeatAt,
            },
            {
                id: opsWorkerId,
                workspaceId,
                employeeId: employeeOpsId,
                pickupSource: 'startnoow_runtime_mcp',
                tool: 'claude_code',
                clientId: `e2e-ops-client-${suffix}`,
                clientVersion: 'startnoow-runtime-mcp/0.4.0',
                hostLabel: 'E2E Ops Mac',
                os: 'darwin',
                status: 'STOPPED',
                policyRevision: 5,
                pausedAt: opsWorkerPausedAt,
                pauseReason: '等待仓库访问权限恢复',
                pauseMode: 'NO_NEW_PICKUPS',
                lastSummary: '等待权限恢复后继续领取',
                currentRunId: null,
                currentAttemptId: null,
                lastHeartbeatAt: opsWorkerHeartbeatAt,
                lastSeenAt: opsWorkerHeartbeatAt,
                lastStartedAt: new Date(finishedAt.getTime() - 90 * 60 * 1000),
                lastStoppedAt: opsWorkerStoppedAt,
                updatedAt: opsWorkerHeartbeatAt,
            },
        ],
    })

    await prisma.runAttempt.create({
        data: {
            id: completedAttemptId,
            runId: completedRunId,
            attemptNo: 1,
            status: 'COMPLETED',
            completedAt: finishedAt,
        },
    })

    await prisma.agentRunArtifact.createMany({
        data: [
            {
                id: completedSummaryArtifactId,
                runId: completedRunId,
                attemptId: completedAttemptId,
                type: 'RUN_SUMMARY',
                title: '执行总结',
                content: '已完成 Runtime 看板交互验证，并整理了最终交付说明。',
                metadata: Prisma.JsonNull,
                createdAt: finishedAt,
            },
            {
                id: completedPatchArtifactId,
                runId: completedRunId,
                attemptId: completedAttemptId,
                type: 'PATCH_ARTIFACT',
                title: 'runtime-workspace.patch',
                content: null,
                metadata: {
                    uri: 'https://example.com/artifacts/runtime-workspace.patch',
                },
                createdAt: finishedAt,
            },
            {
                id: completedBranchArtifactId,
                runId: completedRunId,
                attemptId: completedAttemptId,
                type: 'LOCAL_BRANCH',
                title: 'feature/runtime-workspace-freeze',
                content: 'feature/runtime-workspace-freeze',
                metadata: {
                    uri: 'https://example.com/branches/feature/runtime-workspace-freeze',
                },
                createdAt: finishedAt,
            },
            {
                id: completedTestResultArtifactId,
                runId: completedRunId,
                attemptId: completedAttemptId,
                type: 'TEST_RESULT',
                title: 'vitest-report.txt',
                content: 'PASS 42 tests',
                metadata: {
                    uri: 'https://example.com/test-results/runtime-workspace-vitest.txt',
                },
                createdAt: finishedAt,
            },
        ],
    })

    await prisma.executionReadyTaskPacket.createMany({
        data: [
            {
                id: waitingPacketId,
                workspaceId,
                projectId: projectAlphaId,
                taskId: waitingTaskId,
                generatedByEmployeeId: employeeDevId,
                version: 1,
                status: 'ACTIVE',
                packetPayload: {
                    packetVersion: 'v1',
                    problemStatement: '等待本地领取后补齐运行时接入逻辑',
                    technicalGoal: '在本地仓库完成 pickup 与结果回写链路',
                    definitionOfDone: '本地执行完成并回写结果摘要',
                    targetRepositoryName: repoAlphaName,
                    targetModules: ['runtime', 'pickup'],
                    targetPaths: ['apps/runtime', 'src/lib/ai/runtime'],
                    scopeIn: ['领取任务', '执行验证'],
                    scopeOut: ['生产权限调整'],
                    implementationSteps: ['读取当前任务上下文', '在本地启动执行', '回写执行结果'],
                    acceptanceCriteria: ['任务进入执行中或完成态', '结果成功回写到任务详情'],
                    recentClarifications: ['优先验证本地 pickup 路径'],
                },
                packetSummary: '本地 pickup 执行链路',
                generationReason: 'E2E_SEED',
                activatedAt: new Date('2026-04-18T01:30:00.000Z'),
            },
            {
                id: activePacketId,
                workspaceId,
                projectId: projectAlphaId,
                taskId: activeTaskId,
                generatedByEmployeeId: employeeDevId,
                version: 1,
                status: 'ACTIVE',
                packetPayload: {
                    packetVersion: 'v1',
                    problemStatement: '补齐执行中的结果整理与回写',
                    technicalGoal: '确保运行中任务能持续投影状态',
                    definitionOfDone: '执行进度和状态稳定更新',
                    targetRepositoryName: repoAlphaName,
                    targetModules: ['runtime'],
                    targetPaths: ['src/lib/ai/runtime'],
                    scopeIn: ['状态投影'],
                    scopeOut: ['新的 UI 模块'],
                    implementationSteps: ['读取当前 run', '整理状态投影'],
                    acceptanceCriteria: ['运行时状态持续刷新'],
                    recentClarifications: ['只处理当前运行态任务'],
                },
                packetSummary: '运行态回写',
                generationReason: 'E2E_SEED',
                activatedAt: new Date('2026-04-18T01:35:00.000Z'),
            },
            {
                id: blockedPacketId,
                workspaceId,
                projectId: projectBetaId,
                taskId: blockedTaskId,
                generatedByEmployeeId: employeeOpsId,
                version: 1,
                status: 'ACTIVE',
                packetPayload: {
                    packetVersion: 'v1',
                    problemStatement: '修复仓库权限缺失导致的阻塞',
                    technicalGoal: '确认阻塞原因并恢复本地执行',
                    definitionOfDone: '阻塞解除后重新进入待执行',
                    targetRepositoryName: repoBetaName,
                    targetModules: ['docs-runtime'],
                    targetPaths: ['docs/runtime'],
                    scopeIn: ['权限确认', '阻塞恢复'],
                    scopeOut: ['业务功能修改'],
                    implementationSteps: ['检查仓库绑定', '修复本地访问权限', '重新派发任务'],
                    acceptanceCriteria: ['阻塞原因明确', '任务可重新领取'],
                    recentClarifications: ['先解决仓库访问权限问题'],
                },
                packetSummary: '仓库权限阻塞修复',
                generationReason: 'E2E_SEED',
                activatedAt: new Date('2026-04-18T01:40:00.000Z'),
            },
            {
                id: completedPacketId,
                workspaceId,
                projectId: projectBetaId,
                taskId: completedTaskId,
                generatedByEmployeeId: employeeOpsId,
                version: 1,
                status: 'ACTIVE',
                packetPayload: {
                    packetVersion: 'v1',
                    problemStatement: '整理补丁并完成交付',
                    technicalGoal: '确保已完成任务产物可追溯',
                    definitionOfDone: '交付物和摘要均可查看',
                    targetRepositoryName: repoBetaName,
                    targetModules: ['docs-runtime'],
                    targetPaths: ['docs/runtime'],
                    scopeIn: ['交付整理'],
                    scopeOut: ['新增功能开发'],
                    implementationSteps: ['汇总补丁', '写回产物摘要'],
                    acceptanceCriteria: ['交付结果可查看'],
                    recentClarifications: ['仅整理已完成结果'],
                },
                packetSummary: '交付整理',
                generationReason: 'E2E_SEED',
                activatedAt: new Date('2026-04-18T01:45:00.000Z'),
            },
        ],
    })

    await prisma.askHumanRequest.create({
        data: {
            id: blockedAskHumanRequestId,
            workspaceId,
            projectId: projectBetaId,
            taskId: blockedTaskId,
            runId: blockedRunId,
            attemptId: null,
            employeeId: employeeOpsId,
            type: 'SCOPE_CONFIRMATION',
            status: 'OPEN',
            title: '确认仓库访问权限',
            question: '请确认是否允许项目经理等待你补齐仓库访问权限后继续派发。',
            contextSummary: 'AI 执行因仓库权限缺失被阻塞。',
            impactSummary: '未确认前阻塞任务无法继续推进。',
            blockerCode: 'MISSING_REPO_ACCESS',
            optionsPayload: [
                {
                    value: 'grant_access',
                    label: '补齐访问权限',
                },
            ],
            recommendedOptionValue: 'grant_access',
            createdAt: new Date(finishedAt.getTime() - 10 * 60 * 1000),
        },
    })

    await prisma.projectManagerActionLog.create({
        data: {
            id: blockedAskHumanActionLogId,
            workspaceId,
            projectId: projectBetaId,
            employeeId: employeeOpsId,
            actionType: 'TASK_RUNTIME_ASK_HUMAN_ESCALATED',
            actionStatus: 'TRIGGERED',
            summary: 'AI 执行已升级 Ask Human：仓库访问权限缺失',
            actionPayload: {
                taskId: blockedTaskId,
                runId: blockedRunId,
                blockerCode: 'MISSING_REPO_ACCESS',
                recoveryKind: 'BLOCKED',
                askHumanRequestId: blockedAskHumanRequestId,
                summary: '仓库访问权限缺失，等待人工确认后继续推进。',
            },
            createdAt: new Date(finishedAt.getTime() - 5 * 60 * 1000),
        },
    })

    return {
        workspaceId,
        projectAlphaId,
        projectBetaId,
        projectAlphaName,
        projectBetaName,
        repoAlphaId,
        repoBetaId,
        repoAlphaName,
        repoBetaName,
        employeeDevId,
        employeeOpsId,
        employeeDevName,
        employeeOpsName,
        devWorkerId,
        opsWorkerId,
        waitingTaskId,
        activeTaskId,
        blockedTaskId,
        completedTaskId,
        waitingRunId,
        activeRunId,
        blockedRunId,
        completedRunId,
        previousCompletedTaskRunId,
        completedAttemptId,
        completedSummaryArtifactId,
        completedBranchArtifactId,
        completedPatchArtifactId,
        completedTestResultArtifactId,
        blockedAskHumanRequestId,
        blockedAskHumanActionLogId,
        waitingTaskTitle,
        activeTaskTitle,
        blockedTaskTitle,
        completedTaskTitle,
        userId: user.id,
    }
}

test.beforeAll(async () => {
    await prisma.$connect()
    await ensureRuntimeAiExecutionTables()
})

test.afterAll(async () => {
    await prisma.$disconnect()
})

test('workspace ai execution: filters projected cards, returns through detail view, and shows lightweight ai task summaries', async ({ page }) => {
    const fixture = await seedWorkspaceAiExecutionFixture()

    try {
        await loginIfNeeded(page)
        await page.goto(`/dashboard?view=ai-execution&id=${fixture.workspaceId}`, {
            waitUntil: 'domcontentloaded',
        })

        await expect(page.getByText(AI_EXECUTION_LABEL).first()).toBeVisible()
        await expect(page.getByTestId('workspace-ai-overview-waiting')).toBeVisible()
        await expect(page.getByTestId('workspace-ai-overview-active')).toBeVisible()
        await expect(page.getByTestId('workspace-ai-overview-blocked')).toBeVisible()
        await expect(page.getByTestId('workspace-ai-overview-completed-today')).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.waitingTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.waitingTaskId}`)).toContainText('新启动')
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.activeTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.completedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`ai-member-console-card-${fixture.employeeDevId}`)).toContainText('在线 Worker 1')
        await expect(page.getByTestId(`ai-member-console-card-${fixture.employeeDevId}`)).toContainText('Worker 运行态')
        await expect(page.getByTestId(`ai-member-console-worker-${fixture.devWorkerId}`)).toContainText('Codex · E2E Dev Mac')
        await expect(page.getByTestId(`ai-member-console-worker-${fixture.devWorkerId}`)).toContainText('执行中')
        await expect(page.getByTestId(`ai-member-console-worker-${fixture.devWorkerId}`)).toContainText('运行中')
        await expect(page.getByTestId(`ai-member-console-card-${fixture.employeeOpsId}`)).toContainText('已暂停 1')
        await expect(page.getByTestId(`ai-member-console-worker-${fixture.opsWorkerId}`)).toContainText('Claude Code · E2E Ops Mac')
        await expect(page.getByTestId(`ai-member-console-worker-${fixture.opsWorkerId}`)).toContainText('已停止')
        await expect(page.getByTestId(`ai-member-console-worker-${fixture.opsWorkerId}`)).toContainText('已暂停')
        await expect(page.getByTestId(`ai-member-console-worker-${fixture.opsWorkerId}`)).toContainText('等待仓库访问权限恢复')

        await page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`).click()
        await page.waitForURL(new RegExp(`view=task-detail&id=${fixture.blockedTaskId}`))
        await expect(page.getByTestId('workspace-breadcrumb')).toContainText(AI_EXECUTION_LABEL)
        await expect(page.getByTestId('task-ai-summary-panel')).toBeVisible()
        await expect(page.getByTestId('task-ai-summary-status')).toHaveText('待确认')
        await expect(page.getByTestId('task-ai-summary-text')).toContainText('权限')
        await expect(page.getByTestId('task-ai-summary-actions-panel')).toBeVisible()
        await expect(page.getByTestId('task-ai-summary-restart-button')).toBeDisabled()
        await expect(page.getByTestId('task-ai-summary-copy-pickup-button')).toBeVisible()
        await expect(page.getByTestId('task-ai-summary-open-execution-button')).toBeVisible()
        await expect(page.getByTestId('task-ai-packet-summary-panel')).toContainText('仓库权限阻塞修复')
        await expect(page.getByTestId('task-ai-recovery-panel')).toBeVisible()
        await expect(page.getByTestId('task-ai-recovery-panel')).toContainText('项目经理恢复动作')
        await expect(page.getByTestId('task-ai-recovery-panel')).toContainText('已升级 Ask Human')
        await expect(page.getByTestId('task-ai-recovery-panel')).toContainText('阻塞恢复')
        await expect(page.getByTestId('task-ai-recovery-panel')).toContainText('MISSING_REPO_ACCESS')
        await expect(page.getByTestId('task-ai-recovery-panel')).toContainText(fixture.blockedAskHumanRequestId)
        await page.getByTestId('task-ai-summary-open-execution-button').click()
        await page.waitForURL(new RegExp(`view=ai-execution&id=${fixture.workspaceId}.*aiEmployeeFilter=${fixture.employeeOpsId}.*aiRepositoryFilter=${fixture.repoBetaId}`))
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`)).toBeVisible()
        await page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`).click()
        await page.waitForURL(new RegExp(`view=task-detail&id=${fixture.blockedTaskId}`))
        await page.getByTestId('workspace-breadcrumb').getByRole('button', { name: AI_EXECUTION_LABEL, exact: true }).click()
        await page.waitForURL(new RegExp(`view=ai-execution&id=${fixture.workspaceId}`))
        await page.getByRole('button', { name: '清除筛选' }).click()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.waitingTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.activeTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.completedTaskId}`)).toBeVisible()

        await page.getByTestId(`workspace-ai-task-card-${fixture.completedTaskId}`).click()
        await page.waitForURL(new RegExp(`view=task-detail&id=${fixture.completedTaskId}`))
        await expect(page.getByTestId('task-ai-summary-panel')).toBeVisible()
        await expect(page.getByTestId('task-ai-summary-status')).toHaveText('已完成')
        await expect(page.getByTestId('task-ai-summary-text')).toContainText('交付')
        await expect(page.getByTestId('task-ai-packet-summary-panel')).toContainText('交付整理')
        await expect(page.getByTestId('task-runtime-recent-runs-panel')).toHaveCount(0)
        await expect(page.getByTestId('task-runtime-artifacts-panel')).toHaveCount(0)
        await page.getByTestId('workspace-breadcrumb').getByRole('button', { name: AI_EXECUTION_LABEL, exact: true }).click()
        await page.waitForURL(new RegExp(`view=ai-execution&id=${fixture.workspaceId}`))
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.completedTaskId}`)).toBeVisible()

        await selectFilterOption(page, 'workspace-ai-status-filter', '待本地执行')
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.waitingTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.activeTaskId}`)).toHaveCount(0)
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`)).toHaveCount(0)

        await page.getByRole('button', { name: '清除筛选' }).click()

        await selectFilterOption(page, 'workspace-ai-employee-filter', fixture.employeeOpsName)
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.completedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.waitingTaskId}`)).toHaveCount(0)

        await page.getByRole('button', { name: '清除筛选' }).click()
        await selectFilterOption(page, 'workspace-ai-project-filter', fixture.projectAlphaName)
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.waitingTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.activeTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`)).toHaveCount(0)

        await page.getByRole('button', { name: '清除筛选' }).click()
        await selectFilterOption(page, 'workspace-ai-repository-filter', `GITHUB / ${fixture.repoBetaName}`)
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.completedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.waitingTaskId}`)).toHaveCount(0)

        await page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`).click()
        await page.waitForURL(new RegExp(`view=task-detail&id=${fixture.blockedTaskId}`))
        await expect(page.getByTestId('workspace-breadcrumb')).toContainText(AI_EXECUTION_LABEL)
        await page.getByTestId('workspace-breadcrumb').getByRole('button', { name: AI_EXECUTION_LABEL, exact: true }).click()
        await page.waitForURL(new RegExp(`view=ai-execution&id=${fixture.workspaceId}.*aiRepositoryFilter=${fixture.repoBetaId}`))
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.blockedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.completedTaskId}`)).toBeVisible()
        await expect(page.getByTestId(`workspace-ai-task-card-${fixture.waitingTaskId}`)).toHaveCount(0)

        await page.goto(`/dashboard?view=project&id=${fixture.projectBetaId}`, {
            waitUntil: 'domcontentloaded',
        })
        await expect(page.getByRole('heading', { name: fixture.projectBetaName })).toBeVisible()
        await expect(page.getByText('项目经理').first()).toBeVisible()
        await expect(page.getByText('恢复链路')).toBeVisible({ timeout: 15000 })
        await expect(page.getByText('有 1 个 AI 研发任务已升级为人工确认')).toBeVisible()
        await expect(page.getByText(`最近恢复：${fixture.blockedTaskTitle}`)).toBeVisible()
        await expect(page.getByText(`待处理：${fixture.blockedTaskTitle}`)).toBeVisible()
    } finally {
        await prisma.localRuntimeWorker.deleteMany({
            where: {
                id: {
                    in: [fixture.devWorkerId, fixture.opsWorkerId],
                },
            },
        })
        await prisma.projectManagerActionLog.deleteMany({
            where: {
                id: fixture.blockedAskHumanActionLogId,
            },
        })
        await prisma.askHumanRequest.deleteMany({
            where: {
                id: fixture.blockedAskHumanRequestId,
            },
        })
        await prisma.executionReadyTaskPacket.deleteMany({
            where: {
                taskId: {
                    in: [
                        fixture.waitingTaskId,
                        fixture.activeTaskId,
                        fixture.blockedTaskId,
                        fixture.completedTaskId,
                    ],
                },
            },
        })
        await prisma.agentRunArtifact.deleteMany({
            where: {
                id: {
                    in: [
                        fixture.completedSummaryArtifactId,
                        fixture.completedBranchArtifactId,
                        fixture.completedPatchArtifactId,
                        fixture.completedTestResultArtifactId,
                    ],
                },
            },
        })
        await prisma.runAttempt.deleteMany({
            where: {
                id: {
                    in: [fixture.completedAttemptId],
                },
            },
        })
        await prisma.agentRun.deleteMany({
            where: {
                id: {
                    in: [
                        fixture.waitingRunId,
                        fixture.activeRunId,
                        fixture.blockedRunId,
                        fixture.previousCompletedTaskRunId,
                        fixture.completedRunId,
                    ],
                },
            },
        })
        await prisma.task.deleteMany({
            where: {
                id: {
                    in: [
                        fixture.waitingTaskId,
                        fixture.activeTaskId,
                        fixture.blockedTaskId,
                        fixture.completedTaskId,
                    ],
                },
            },
        })
        await prisma.projectMember.deleteMany({
            where: {
                projectId: {
                    in: [fixture.projectAlphaId, fixture.projectBetaId],
                },
            },
        })
        await prisma.project.deleteMany({
            where: {
                id: {
                    in: [fixture.projectAlphaId, fixture.projectBetaId],
                },
            },
        })
        await prisma.repository.deleteMany({
            where: {
                id: {
                    in: [fixture.repoAlphaId, fixture.repoBetaId],
                },
            },
        })
        await prisma.aiEmployee.deleteMany({
            where: {
                id: {
                    in: [fixture.employeeDevId, fixture.employeeOpsId],
                },
            },
        })
    }
})
