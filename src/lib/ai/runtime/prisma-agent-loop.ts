import { prisma } from '@/lib/prisma'
import type { AgentLoop, AgentLoopExecuteInput, AgentLoopExecuteResult } from './agent-loop'
import { CanonicalRuntimeEventMapper } from './event-mapper'
import type { ExecutionHost } from './execution-host'
import type { PreflightService } from './preflight-service'
import { PrismaPreflightService } from './prisma-preflight-service'
import { PrismaServerRunEventPublisher } from './prisma-server-run-event-publisher'
import { PrismaTaskExecutionOrchestrator } from './prisma-task-execution-orchestrator'
import type { PlatformDirectExecutionFactRelayPort } from './platform-direct-execution-fact-relay'
import type { RuntimeDbClient } from './runtime-access'
import type { TaskExecutionOrchestrator } from './task-execution-orchestrator'
import type { RunPreflightPayload } from './types'

type AgentLoopServerEventPublisher = Pick<PrismaServerRunEventPublisher, 'publishStageChanged'>

function summarizeDeliveryPolicy(input: AgentLoopExecuteInput): string {
    const bundle = input.envelope.capabilityBundle
    if (!bundle) {
        return 'Delivery policy follows the runtime profile defaults.'
    }

    const deliveryModes: string[] = []

    if (bundle.allowPatchArtifactDelivery) {
        deliveryModes.push('patch')
    }

    if (bundle.allowLocalBranchDelivery) {
        deliveryModes.push('local-branch')
    }

    if (bundle.allowRemotePush) {
        deliveryModes.push('remote-push')
    }

    return deliveryModes.length > 0
        ? `Allowed delivery modes: ${deliveryModes.join(', ')}.`
        : 'No delivery mode is enabled in the current capability bundle.'
}

function buildPlatformDirectPreflightPayload(input: AgentLoopExecuteInput): RunPreflightPayload {
    const capabilityBundle = input.envelope.capabilityBundle
    const checks: RunPreflightPayload['checks'] = [
        {
            code: 'GUARDIAN_CAPABILITY_BUNDLE_READY',
            status: 'PASSED',
            message:
                input.envelope.guardianDecisionMode === 'ALLOW_WITH_GUARDRAILS'
                    ? 'Capability bundle compiled with runtime guardrails.'
                    : 'Capability bundle compiled for runtime execution.',
        },
    ]

    if (capabilityBundle) {
        checks.push(
            {
                code: 'CAPABILITY_COMMAND_PROFILES_READY',
                status: 'PASSED',
                message: `Allowed command profiles: ${capabilityBundle.allowedCommandProfiles.join(', ')}.`,
            },
            {
                code: 'CAPABILITY_NETWORK_PROFILES_READY',
                status: 'PASSED',
                message: `Network profiles: ${capabilityBundle.networkProfiles.join(', ')}.`,
            },
            {
                code: 'CAPABILITY_DELIVERY_POLICY_READY',
                status: 'PASSED',
                message: summarizeDeliveryPolicy(input),
            }
        )
    }

    if (
        input.envelope.preflightRequirementsSnapshot
        && Object.keys(input.envelope.preflightRequirementsSnapshot).length > 0
    ) {
        checks.push({
            code: 'PREFLIGHT_REQUIREMENTS_COMPILED',
            status: 'PASSED',
            message: 'Preflight requirements snapshot compiled into the envelope.',
        })
    }

    return {
        runId: input.run.id,
        attemptId: input.attempt.id,
        attemptNo: input.attempt.attemptNo,
        pickupLeaseVersion: 0,
        bundleSequence: 0,
        status: 'PASSED',
        summary:
            input.envelope.guardianDecisionMode === 'ALLOW_WITH_GUARDRAILS'
                ? 'Platform-direct preflight passed with runtime guardrails.'
                : 'Platform-direct preflight passed.',
        checks,
    }
}

export class PrismaAgentLoop implements AgentLoop {
    constructor(
        private readonly executionHost: ExecutionHost,
        private readonly db: RuntimeDbClient = prisma,
        private readonly orchestrator: TaskExecutionOrchestrator = new PrismaTaskExecutionOrchestrator(),
        private readonly serverEventPublisher: AgentLoopServerEventPublisher = new PrismaServerRunEventPublisher(db),
        private readonly preflightService: PreflightService = new PrismaPreflightService(),
        private readonly factRelay: Pick<PlatformDirectExecutionFactRelayPort, 'relayPreflight'> | null = null
    ) { }

    async execute(input: AgentLoopExecuteInput): Promise<AgentLoopExecuteResult> {
        const preflightPayload = buildPlatformDirectPreflightPayload(input)

        await this.preflightService.accept(
            input.attempt,
            preflightPayload,
            {
                batchId: `server:preflight:${input.attempt.id}:${input.envelope.idempotencyKey}`,
                source: 'runtime-server',
                eventMapper: new CanonicalRuntimeEventMapper({
                    executionThreadId: input.envelope.executionThreadId,
                    taskId: input.envelope.taskId,
                    workspaceId: input.envelope.workspaceId,
                    defaultSource: 'runtime-server',
                }),
            }
        )

        if (this.factRelay) {
            await this.factRelay.relayPreflight(input.envelope, preflightPayload)
        }

        const startResult = await this.executionHost.startRun(input.envelope)
        const startedAt = startResult.runtimeSessionRef.startedAt ?? new Date()

        await this.db.runAttempt.update({
            where: {
                id: input.attempt.id,
            },
            data: {
                runtimeSessionRef: startResult.runtimeSessionRef.id,
                hostExecutionRef: startResult.runtimeSessionRef.hostExecutionRef ?? undefined,
                startedAt,
            },
        })

        await this.serverEventPublisher.publishStageChanged({
            runId: input.run.id,
            attemptId: input.attempt.id,
            attemptNo: input.attempt.attemptNo,
            stage: 'RUNNING',
            attemptStatus: 'RUNNING',
            stageKey: startResult.runtimeSessionRef.id,
            summary: 'Runtime host started execution',
            startedAt,
            occurredAt: startedAt,
            payload: {
                runtimeSessionRef: startResult.runtimeSessionRef.id,
                hostExecutionRef: startResult.runtimeSessionRef.hostExecutionRef ?? undefined,
                providerSessionId: startResult.runtimeSessionRef.providerSessionId ?? undefined,
            },
        })

        const completion = startResult.completion
            ? await this.orchestrator.finalizeCompletion({
                run: input.run,
                attempt: input.attempt,
                completion: startResult.completion,
                latestProjectedState: null,
            })
            : null

        return {
            runtimeSessionRef: startResult.runtimeSessionRef,
            completion,
        }
    }
}
