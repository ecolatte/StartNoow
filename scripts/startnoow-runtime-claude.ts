import process from 'process'
import {
    ClaudeCliSessionRunner,
    ClaudeManualMcpExecutionController,
    ClaudeManualMcpWorker,
    LocalWorkerPresenceController,
    parseLocalExecutionCwdMap,
    StartNoowRuntimeMcpClient,
    loadStartNoowRuntimeMcpConfigFromEnv,
} from '@/lib/ai/mcp'

type ParsedArgs = {
    showHelp: boolean
    listOnly: boolean
    verbose: boolean
    workerMode: boolean
    once: boolean
    pollIntervalMs?: number
    runId?: string
    attemptId?: string
}

type WorkerLogState = {
    key: string
    suppressedCycles: number
}

const WORKER_REPEAT_LOG_INTERVAL = 12

function buildUsage(): string {
    return [
        'Usage:',
        '  npm run mcp:runtime:claude -- --help',
        '  npm run mcp:runtime:claude -- --list',
        '  npm run mcp:runtime:claude -- --verbose',
        '  npm run mcp:runtime:claude -- --worker --once',
        '  npm run mcp:runtime:claude -- --worker --poll-interval-ms 5000',
        '  npm run mcp:runtime:claude -- --run-id <runId> --attempt-id <attemptId>',
        '',
        'Fallback environment targeting:',
        '  STARTNOOW_RUN_ID',
        '  STARTNOOW_ATTEMPT_ID',
        '',
        'Required environment for execution:',
        '  STARTNOOW_LOCAL_ACCESS_TOKEN',
        '  STARTNOOW_WORKSPACE_ID',
        '',
        'Optional local routing override:',
        '  STARTNOOW_CLAUDE_CWD_MAP={"repositoryId:repo_xxx":"/path/to/repo","projectId:proj_xxx":"../other-repo"}',
    ].join('\n')
}

function requireArgValue(flag: string, value: string | undefined): string {
    if (!value?.trim()) {
        throw new Error(`Missing value for ${flag}\n\n${buildUsage()}`)
    }

    return value.trim()
}

function requirePositiveInt(flag: string, value: string | undefined): number {
    const parsed = Number.parseInt(requireArgValue(flag, value), 10)
    if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`Invalid value for ${flag}: ${value}\n\n${buildUsage()}`)
    }

    return parsed
}

function parseArgs(argv: string[]): ParsedArgs {
    const parsed: ParsedArgs = {
        showHelp: false,
        listOnly: false,
        verbose: false,
        workerMode: false,
        once: false,
    }

    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index]

        switch (arg) {
            case '--help':
            case '-h':
                parsed.showHelp = true
                break
            case '--list':
                parsed.listOnly = true
                break
            case '--verbose':
                parsed.verbose = true
                break
            case '--worker':
                parsed.workerMode = true
                break
            case '--once':
                parsed.once = true
                break
            case '--poll-interval-ms':
                parsed.pollIntervalMs = requirePositiveInt(arg, argv[index + 1])
                index += 1
                break
            case '--run-id':
                parsed.runId = requireArgValue(arg, argv[index + 1])
                index += 1
                break
            case '--attempt-id':
                parsed.attemptId = requireArgValue(arg, argv[index + 1])
                index += 1
                break
            default:
                throw new Error(`Unknown argument: ${arg}\n\n${buildUsage()}`)
        }
    }

    if ((parsed.runId && !parsed.attemptId) || (!parsed.runId && parsed.attemptId)) {
        throw new Error(`Both --run-id and --attempt-id must be provided together.\n\n${buildUsage()}`)
    }

    if (parsed.listOnly && (parsed.runId || parsed.attemptId)) {
        throw new Error(`--list cannot be combined with --run-id/--attempt-id.\n\n${buildUsage()}`)
    }

    if (parsed.once && !parsed.workerMode) {
        throw new Error(`--once requires --worker.\n\n${buildUsage()}`)
    }

    return parsed
}

function readEnvAttemptTarget(env: NodeJS.ProcessEnv): {
    runId?: string
    attemptId?: string
} {
    const runId = env.STARTNOOW_RUN_ID?.trim()
    const attemptId = env.STARTNOOW_ATTEMPT_ID?.trim()

    if ((runId && !attemptId) || (!runId && attemptId)) {
        throw new Error('STARTNOOW_RUN_ID and STARTNOOW_ATTEMPT_ID must be provided together')
    }

    return {
        runId: runId || undefined,
        attemptId: attemptId || undefined,
    }
}

function readBooleanEnv(value: string | undefined, fallback = false): boolean {
    if (!value) {
        return fallback
    }

    return value === '1' || value.toLowerCase() === 'true'
}

function readListEnv(value: string | undefined): string[] | undefined {
    if (!value?.trim()) {
        return undefined
    }

    const items = value
        .split(',')
        .map(item => item.trim())
        .filter(Boolean)

    return items.length > 0 ? items : undefined
}

function formatProgressLine(batchId: string, event: {
    type: string
    summary?: string | null
    stage?: string | null
}): string {
    return [
        `[progress:${batchId}]`,
        event.type,
        event.stage ? `stage=${event.stage}` : null,
        event.summary ?? null,
    ]
        .filter(Boolean)
        .join(' ')
}

function summarizeExecutionResult(result: Awaited<ReturnType<ClaudeManualMcpExecutionController['executeAttempt']>>): string {
    if (result.kind === 'blocked_preflight') {
        return `Blocked at preflight: ${result.preflight.summary ?? result.preflight.checks[0]?.message ?? 'unknown blocker'}`
    }

    if (result.leaseRelease) {
        return [
            `Canceled Claude Code execution for ${result.bundle.runId}/${result.bundle.attemptId}.`,
            `leaseStatus=${result.leaseRelease.lease.leaseStatus}`,
            `pickupLeaseVersion=${result.leaseRelease.lease.pickupLeaseVersion}`,
        ].join(' ')
    }

    const completion = result.execution?.completion
    if (!completion) {
        return `Started Claude Code execution for ${result.bundle.runId}/${result.bundle.attemptId} without a terminal completion payload.`
    }

    return [
        `Completed Claude Code execution for ${result.bundle.runId}/${result.bundle.attemptId}.`,
        `decision=${completion.decision}`,
        `outcome=${completion.outcomeStatus}`,
        `summary=${completion.summary}`,
    ].join(' ')
}

function signalExitCode(signal: NodeJS.Signals): number {
    switch (signal) {
        case 'SIGINT':
            return 130
        case 'SIGTERM':
            return 143
        default:
            return 1
    }
}

function summarizeWorkerCycle(result: Awaited<ReturnType<ClaudeManualMcpWorker['runCycle']>>): string {
    switch (result.kind) {
        case 'executed':
            return result.execution
                ? summarizeExecutionResult(result.execution)
                : `Executed ${result.target?.runId}/${result.target?.attemptId}`
        case 'idle':
            return 'Worker idle: no pending local Claude Code attempts.'
        case 'ambiguous':
            return `Worker skipped auto-pick because ${result.pending?.length ?? 0} pending attempts are available.`
        case 'target_not_ready':
            return `Worker target ${result.target?.runId}/${result.target?.attemptId} is not waiting for pickup yet.`
        default:
            return 'Worker cycle completed.'
    }
}

function buildWorkerCycleLogKey(result: Awaited<ReturnType<ClaudeManualMcpWorker['runCycle']>>): string {
    return JSON.stringify({
        kind: result.kind,
        target: result.target ?? null,
        pending: (result.pending ?? []).map(item => `${item.runId}/${item.attemptId}`),
    })
}

function createVerboseWorkerLogger(): {
    onCycleResult: NonNullable<ConstructorParameters<typeof ClaudeManualMcpWorker>[1]>['onCycleResult']
    onExecutionError: NonNullable<ConstructorParameters<typeof ClaudeManualMcpWorker>[1]>['onExecutionError']
    onBackoff: NonNullable<ConstructorParameters<typeof ClaudeManualMcpWorker>[1]>['onBackoff']
} {
    let lastState: WorkerLogState | null = null

    return {
        onCycleResult: result => {
            const summary = summarizeWorkerCycle(result)

            if (result.kind === 'executed') {
                lastState = null
                console.log(`[worker] ${summary}`)
                return
            }

            const key = buildWorkerCycleLogKey(result)
            if (!lastState || lastState.key !== key) {
                lastState = {
                    key,
                    suppressedCycles: 0,
                }
                console.log(`[worker] ${summary}`)
                return
            }

            lastState.suppressedCycles += 1
            if (lastState.suppressedCycles >= WORKER_REPEAT_LOG_INTERVAL) {
                console.log(`[worker] ${summary} (repeated ${lastState.suppressedCycles + 1} cycles)`)
                lastState.suppressedCycles = 0
            }
        },
        onExecutionError: ({ error, consecutiveErrors }) => {
            lastState = null
            console.error(`[worker] Execution cycle failed (consecutiveErrors=${consecutiveErrors})`, error)
        },
        onBackoff: ({ delayMs, consecutiveErrors }) => {
            console.log(`[worker] Backing off for ${delayMs}ms before retry ${consecutiveErrors + 1}.`)
        },
    }
}

async function main(): Promise<void> {
    const args = parseArgs(process.argv.slice(2))

    if (args.showHelp) {
        console.log(buildUsage())
        return
    }

    const config = loadStartNoowRuntimeMcpConfigFromEnv({
        ...process.env,
        STARTNOOW_RUNTIME_TOOL: process.env.STARTNOOW_RUNTIME_TOOL?.trim() || 'claude_code',
    })
    const verbose = args.verbose || readBooleanEnv(process.env.STARTNOOW_CLAUDE_VERBOSE, false)
    const cwd = process.env.STARTNOOW_CLAUDE_CWD?.trim() || process.cwd()
    const cwdMap = parseLocalExecutionCwdMap(process.env.STARTNOOW_CLAUDE_CWD_MAP)
    const client = new StartNoowRuntimeMcpClient(config)
    const runner = new ClaudeCliSessionRunner({
        command: process.env.STARTNOOW_CLAUDE_COMMAND?.trim() || undefined,
        cwd,
        cwdMap,
        permissionMode: (
            process.env.STARTNOOW_CLAUDE_PERMISSION_MODE?.trim() as
                | 'acceptEdits'
                | 'bypassPermissions'
                | 'default'
                | 'delegate'
                | 'dontAsk'
                | 'plan'
                | undefined
        ) ?? 'acceptEdits',
        model: process.env.STARTNOOW_CLAUDE_MODEL?.trim() || undefined,
        fallbackModel: process.env.STARTNOOW_CLAUDE_FALLBACK_MODEL?.trim() || undefined,
        claudeConfigDir: process.env.STARTNOOW_CLAUDE_CONFIG_DIR?.trim() || process.env.CLAUDE_CONFIG_DIR?.trim() || undefined,
        settings: process.env.STARTNOOW_CLAUDE_SETTINGS?.trim() || undefined,
        systemPrompt: process.env.STARTNOOW_CLAUDE_SYSTEM_PROMPT?.trim() || undefined,
        appendSystemPrompt: process.env.STARTNOOW_CLAUDE_APPEND_SYSTEM_PROMPT?.trim() || undefined,
        additionalDirectories: readListEnv(process.env.STARTNOOW_CLAUDE_ADD_DIRS),
        allowedTools: readListEnv(process.env.STARTNOOW_CLAUDE_ALLOWED_TOOLS),
        disallowedTools: readListEnv(process.env.STARTNOOW_CLAUDE_DISALLOWED_TOOLS),
        noSessionPersistence: readBooleanEnv(process.env.STARTNOOW_CLAUDE_NO_SESSION_PERSISTENCE, true),
        continueMostRecent: readBooleanEnv(process.env.STARTNOOW_CLAUDE_CONTINUE, false),
        resume: process.env.STARTNOOW_CLAUDE_RESUME?.trim() || undefined,
    })
    const controller = new ClaudeManualMcpExecutionController(client, runner, {
        workspaceId: config.workspaceId,
        onProgressReported: verbose
            ? ({ batchId, events }) => {
                for (const event of events) {
                    console.log(formatProgressLine(batchId, event))
                }
            }
            : undefined,
        onArtifactsUploaded: verbose
            ? ({ artifacts }) => {
                for (const artifact of artifacts) {
                    console.log(`[artifact] ${artifact.type} ${artifact.title}`)
                }
            }
            : undefined,
        onCompletionSubmitted: verbose
            ? ({ completion }) => {
                console.log(`[completion] decision=${completion.decision} outcome=${completion.outcomeStatus} ${completion.summary}`)
            }
            : undefined,
        onLeaseRenewed: verbose
            ? ({ pickupLeaseVersion, leaseExpiresAt }) => {
                console.log(`[lease] renewed -> v${pickupLeaseVersion}${leaseExpiresAt ? ` expiresAt=${leaseExpiresAt}` : ''}`)
            }
            : undefined,
        onLeaseReleased: verbose
            ? ({ pickupLeaseVersion, leaseStatus }) => {
                console.log(`[lease] released -> v${pickupLeaseVersion} status=${leaseStatus}`)
            }
            : undefined,
        localExecutionBaseCwd: cwd,
        localExecutionCwdMap: cwdMap,
    })
    const envTarget = readEnvAttemptTarget(process.env)
    const explicitTarget = {
        runId: args.runId ?? envTarget.runId,
        attemptId: args.attemptId ?? envTarget.attemptId,
    }
    const workerLogger = verbose ? createVerboseWorkerLogger() : null
    const workerPresence = args.workerMode
        ? new LocalWorkerPresenceController(client, {
            workspaceId: config.workspaceId,
            pickupSource: config.pickupSource,
            onReportError: error => {
                console.warn('[worker] Failed to report Claude worker presence', error)
            },
        })
        : null
    const worker = new ClaudeManualMcpWorker(controller, {
        target: {
            runId: explicitTarget.runId,
            attemptId: explicitTarget.attemptId,
        },
        pollIntervalMs: args.pollIntervalMs,
        onExecuteTarget: async target => {
            await workerPresence?.markBusy(
                target,
                `Claude Code worker executing ${target.runId}/${target.attemptId}.`
            )
        },
        onCycleResult: async result => {
            await workerLogger?.onCycleResult?.(result)
            await workerPresence?.applyCycleResult(result, summarizeWorkerCycle(result))
        },
        onExecutionError: async input => {
            await workerLogger?.onExecutionError?.(input)
            await workerPresence?.markError(
                input.error,
                {
                    summary: `Claude Code worker cycle failed after ${input.consecutiveErrors} consecutive error(s).`,
                }
            )
        },
        onBackoff: workerLogger?.onBackoff,
    })
    let receivedSignal: NodeJS.Signals | null = null
    let workerShutdownSummary = 'Claude Code worker stopped.'
    const handleSignal = (signal: NodeJS.Signals) => {
        receivedSignal = signal
        workerShutdownSummary = `Claude Code worker stopped by ${signal}.`
        void controller.cancelActiveExecution(signal)
    }

    process.once('SIGINT', handleSignal)
    process.once('SIGTERM', handleSignal)

    try {
        if (args.listOnly) {
            const pending = await controller.listAssignedTasks()
            console.log(JSON.stringify({
                workspaceId: config.workspaceId,
                pendingCount: pending.items.length,
                items: pending.items,
            }, null, 2))
            return
        }

        if (args.workerMode) {
            await workerPresence?.start('Claude Code worker starting.')
            await worker.runLoop({
                once: args.once,
            })
            return
        }

        const target = {
            runId: explicitTarget.runId,
            attemptId: explicitTarget.attemptId,
        }

        if (!target.runId || !target.attemptId) {
            const pending = await controller.listAssignedTasks()

            if (pending.items.length === 0) {
                console.log('No assigned local Claude Code attempts are waiting for pickup.')
                return
            }

            if (pending.items.length > 1) {
                throw new Error(
                    'Multiple assigned attempts are waiting for pickup. Use --run-id/--attempt-id or set STARTNOOW_RUN_ID and STARTNOOW_ATTEMPT_ID explicitly.'
                )
            }

            target.runId = pending.items[0]!.runId
            target.attemptId = pending.items[0]!.attemptId
        }

        const result = await controller.executeAttempt({
            runId: target.runId,
            attemptId: target.attemptId,
        })

        console.log(summarizeExecutionResult(result))

        if (receivedSignal) {
            process.exitCode = signalExitCode(receivedSignal)
            return
        }

        if (result.kind === 'blocked_preflight') {
            process.exitCode = 2
            return
        }

        const completion = result.execution?.completion
        if (completion && completion.decision !== 'DONE') {
            process.exitCode = 1
        }
    } catch (error) {
        if (args.workerMode) {
            workerShutdownSummary = 'Claude Code worker stopped after fatal execution error.'
        }
        throw error
    } finally {
        if (args.workerMode) {
            await workerPresence?.stop(workerShutdownSummary)
        }
        process.off('SIGINT', handleSignal)
        process.off('SIGTERM', handleSignal)
    }
}

main().catch(error => {
    console.error('[StartNoow Claude runtime] failed to execute local MCP attempt', error)
    process.exit(1)
})
