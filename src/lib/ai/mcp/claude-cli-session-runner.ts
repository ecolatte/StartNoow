import { mkdir } from 'fs/promises'
import os from 'os'
import path from 'path'
import { spawn } from 'child_process'
import { createInterface } from 'readline'
import type { Readable, Writable } from 'stream'
import type { RunBundleResponse } from '@/lib/ai/runtime/payload-schemas'
import type { ClaudeCodeMaterializedRun } from '@/lib/ai/runtime/claude-code-tool-runtime'
import type { RunBundle } from '@/lib/ai/runtime/types'
import type { RunCompletionSubmission } from '@/lib/ai/runtime/task-execution-orchestrator'
import { buildExecutionReadyTaskPacketPromptSection } from '@/lib/ai/runtime/execution-ready-task-packet-brief'
import {
    buildLocalExecutionEnv,
    extractLocalExecutionTarget,
    resolveLocalExecutionCwd,
} from './local-project-routing'
import type {
    ClaudeCodeLocalExecutor,
    ClaudeCodeLocalExecutorStartInput,
    ClaudeCodeLocalExecutorStartResult,
} from './claude-code-local-execution-bridge'

type JsonRecord = Record<string, unknown>

type CloseHandler = (code: number | null, signal: NodeJS.Signals | null) => void
type ErrorHandler = (error: Error) => void

export interface ClaudeCliChildProcessLike {
    stdout: Readable | null
    stderr: Readable | null
    stdin: Writable | null
    kill?(signal?: NodeJS.Signals | number): boolean
    on(event: 'close', listener: CloseHandler): this
    on(event: 'error', listener: ErrorHandler): this
}

export interface ClaudeCliLaunchInput {
    command: string
    args: string[]
    cwd: string
    env: NodeJS.ProcessEnv
}

export type ClaudeCliLauncher = (input: ClaudeCliLaunchInput) => ClaudeCliChildProcessLike

export interface ClaudeCliSessionRunnerOptions {
    command?: string
    cwd?: string
    cwdMap?: Record<string, string>
    permissionMode?: 'acceptEdits' | 'bypassPermissions' | 'default' | 'delegate' | 'dontAsk' | 'plan'
    model?: string
    fallbackModel?: string
    claudeConfigDir?: string
    settings?: string
    systemPrompt?: string
    appendSystemPrompt?: string
    additionalDirectories?: string[]
    allowedTools?: string[]
    disallowedTools?: string[]
    extraArgs?: string[]
    env?: NodeJS.ProcessEnv
    noSessionPersistence?: boolean
    continueMostRecent?: boolean
    resume?: string
    cancelSignal?: NodeJS.Signals
    launcher?: ClaudeCliLauncher
    promptBuilder?: (run: ClaudeCodeMaterializedRun, bundle: RunBundle, bundleResponse: RunBundleResponse) => string
}

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function asBoolean(value: unknown): boolean | null {
    return typeof value === 'boolean' ? value : null
}

function stableJson(value: unknown): string | null {
    if (value === undefined || value === null) {
        return null
    }

    return JSON.stringify(value, null, 2)
}

function resolvePackageMetadataPath(
    input: ClaudeCodeLocalExecutorStartInput,
    key: 'entryFile' | 'settingsFile'
): string | null {
    const relativePath = asString(input.materializeResult.hostPackage.metadata[key])
    if (!relativePath) {
        return null
    }

    return relativePath
}

function resolvePackageFileContent(
    input: ClaudeCodeLocalExecutorStartInput,
    relativePath: string | null
): string | null {
    if (!relativePath) {
        return null
    }

    const packageFile = input.materializeResult.hostPackage.files.find(
        file => file.relativePath === relativePath
    )

    return packageFile?.content ?? null
}

function resolveMaterializedPackagePath(
    input: ClaudeCodeLocalExecutorStartInput,
    key: 'entryFile' | 'settingsFile'
): string | null {
    const rootPath = input.materializeResult.materializedPackage.rootPath
    const relativePath = resolvePackageMetadataPath(input, key)

    if (!rootPath || !relativePath) {
        return null
    }

    return path.join(rootPath, relativePath)
}

function resolveClaudeExecPrompt(
    input: ClaudeCodeLocalExecutorStartInput,
    options: ClaudeCliSessionRunnerOptions
): string {
    const customPrompt = options.promptBuilder?.(
        input.materializedRun,
        input.bundle,
        input.bundleResponse
    )
    if (customPrompt) {
        return customPrompt
    }

    const packagePrompt = resolvePackageFileContent(
        input,
        resolvePackageMetadataPath(input, 'entryFile')
    )
    if (packagePrompt) {
        return packagePrompt
    }

    return buildClaudeExecPrompt(input.materializedRun)
}

function buildPromptSections(run: ClaudeCodeMaterializedRun): string[] {
    const sections: string[] = []

    if (run.execution.taskPacketBrief) {
        sections.push(buildExecutionReadyTaskPacketPromptSection(run.execution.taskPacketBrief))
    }

    sections.push(
        `Goal:\n${run.execution.goal}`,
        `Guardrails:\n${run.execution.guardrailSummary}`,
    )

    if (run.execution.userInstruction) {
        sections.push(`User Instruction:\n${run.execution.userInstruction}`)
    }

    if (run.execution.reason) {
        sections.push(`Run Reason:\n${run.execution.reason}`)
    }

    if (run.promptAssembly.contextSummary) {
        sections.push(`Context Summary:\n${run.promptAssembly.contextSummary}`)
    }

    const structuredBlocks: Array<[string, unknown]> = [
        ['Context Payload', run.promptAssembly.contextPayload],
        ['Instruction Snapshot', run.promptAssembly.instructionSnapshot],
        ['Project Rules Snapshot', run.promptAssembly.projectRulesSnapshot],
        ['Runtime Hooks Snapshot', run.promptAssembly.runtimeHooksSnapshot],
        ['Skill Snapshot', run.promptAssembly.skillSnapshot],
        ['Parallelism Policy', run.promptAssembly.parallelismPolicy],
        ['Preflight Requirements Snapshot', run.promptAssembly.preflightRequirementsSnapshot],
        ['Completion Policy Snapshot', run.promptAssembly.completionPolicySnapshot],
        ['Summary Policy Snapshot', run.promptAssembly.summaryPolicySnapshot],
        ['Artifact Policy Snapshot', run.promptAssembly.artifactPolicySnapshot],
        ['Transport Policies', {
            eventIngestPolicy: run.transport.eventIngestPolicy,
            artifactUploadPolicy: run.transport.artifactUploadPolicy,
            completionSubmissionPolicy: run.transport.completionSubmissionPolicy,
            contextDelivery: run.transport.contextDelivery,
        }],
    ]

    for (const [label, value] of structuredBlocks) {
        const serialized = stableJson(value)
        if (serialized) {
            sections.push(`${label}:\n${serialized}`)
        }
    }

    sections.push(
        [
            'Execution Requirements:',
            '- Treat the execution task packet as the primary execution plan when present.',
            '- Stay within the provided capability bundle and delivery policies.',
            '- Work inside the current repository and avoid bypassing StartNoow guardrails.',
            '- Finish with a concise final response suitable for a RUN_SUMMARY artifact.',
        ].join('\n')
    )

    return sections
}

export function buildClaudeExecPrompt(run: ClaudeCodeMaterializedRun): string {
    return buildPromptSections(run).join('\n\n')
}

function defaultLauncher(input: ClaudeCliLaunchInput): ClaudeCliChildProcessLike {
    return spawn(input.command, input.args, {
        cwd: input.cwd,
        env: input.env,
        stdio: ['pipe', 'pipe', 'pipe'],
    })
}

function buildArgs(
    input: ClaudeCodeLocalExecutorStartInput,
    options: ClaudeCliSessionRunnerOptions
): string[] {
    const args = [
        '-p',
        '--verbose',
        '--output-format',
        'stream-json',
        '--permission-mode',
        options.permissionMode ?? 'acceptEdits',
    ]

    if ((options.permissionMode ?? 'acceptEdits') === 'bypassPermissions') {
        args.push('--dangerously-skip-permissions')
    }

    if (options.noSessionPersistence !== false) {
        args.push('--no-session-persistence')
    }

    if (options.continueMostRecent) {
        args.push('--continue')
    }

    if (options.resume) {
        args.push('--resume', options.resume)
    }

    if (options.model) {
        args.push('--model', options.model)
    }

    if (options.fallbackModel) {
        args.push('--fallback-model', options.fallbackModel)
    }

    const settingsPath = options.settings ?? resolveMaterializedPackagePath(input, 'settingsFile')
    if (settingsPath) {
        args.push('--settings', settingsPath)
    }

    if (options.systemPrompt) {
        args.push('--system-prompt', options.systemPrompt)
    }

    if (options.appendSystemPrompt) {
        args.push('--append-system-prompt', options.appendSystemPrompt)
    }

    for (const directory of options.additionalDirectories ?? []) {
        args.push('--add-dir', directory)
    }

    if (options.allowedTools?.length) {
        args.push('--allowedTools', options.allowedTools.join(','))
    }

    if (options.disallowedTools?.length) {
        args.push('--disallowedTools', options.disallowedTools.join(','))
    }

    for (const extraArg of options.extraArgs ?? []) {
        args.push(extraArg)
    }

    for (const cliArg of input.materializeResult.materializedPackage.cliArgs) {
        args.push(cliArg)
    }

    const prompt = resolveClaudeExecPrompt(input, options)
    args.push(prompt)

    return args
}

function extractProviderSessionId(rawEvents: unknown[]): string | null {
    for (const rawEvent of rawEvents) {
        const record = asRecord(rawEvent)
        if (!record) {
            continue
        }

        if (record.type === 'system' && asString(record.subtype) === 'init') {
            const sessionId = asString(record.session_id)
            if (sessionId) {
                return sessionId
            }
        }

        const sessionId = asString(record.session_id)
        if (sessionId) {
            return sessionId
        }
    }

    return null
}

function resolveLogicalSessionId(input: ClaudeCodeLocalExecutorStartInput): string {
    return asString(input.materializeResult.ir.session.logicalSessionId)
        ?? input.bundle.envelope.executionThreadId
}

function resolveResumeToken(
    input: ClaudeCodeLocalExecutorStartInput,
    options: ClaudeCliSessionRunnerOptions
): string | null {
    return asString(options.resume)
        ?? asString(input.materializeResult.ir.session.resumeToken)
}

function resolveResumable(
    input: ClaudeCodeLocalExecutorStartInput,
    options: ClaudeCliSessionRunnerOptions
): boolean {
    return (
        options.noSessionPersistence === false
        || options.continueMostRecent === true
        || Boolean(resolveResumeToken(input, options))
    )
}

function extractResultRecord(rawEvents: unknown[]): JsonRecord | null {
    for (let index = rawEvents.length - 1; index >= 0; index -= 1) {
        const record = asRecord(rawEvents[index])
        if (record?.type === 'result') {
            return record
        }
    }

    return null
}

function extractAssistantText(rawEvents: unknown[]): string | null {
    for (let index = rawEvents.length - 1; index >= 0; index -= 1) {
        const record = asRecord(rawEvents[index])
        if (record?.type !== 'assistant') {
            continue
        }

        const message = asRecord(record.message)
        const content = Array.isArray(message?.content) ? message.content : []
        const textParts = content
            .map(item => asString(asRecord(item)?.text))
            .filter((value): value is string => Boolean(value))

        if (textParts.length > 0) {
            return textParts.join('\n')
        }
    }

    return null
}

function extractLastErrorMessage(rawEvents: unknown[]): string | null {
    const resultRecord = extractResultRecord(rawEvents)
    const resultText = asString(resultRecord?.result)
    if (resultText) {
        return resultText
    }

    for (let index = rawEvents.length - 1; index >= 0; index -= 1) {
        const record = asRecord(rawEvents[index])
        if (!record) {
            continue
        }

        if (record.type === 'assistant' && asString(record.error)) {
            return asString(record.error)
        }

        if (record.type === 'stderr_line') {
            const text = asString(record.text)
            if (text) {
                return text
            }
        }
    }

    return null
}

function buildExitEvent(
    code: number | null,
    signal: NodeJS.Signals | null
): JsonRecord {
    return {
        type: 'session_exit',
        exit_code: code,
        signal,
        text:
            signal
                ? `Claude Code session exited with signal ${signal}`
                : `Claude Code session exited with code ${code ?? -1}`,
    }
}

function buildCompletion(
    bundle: RunBundle,
    code: number | null,
    signal: NodeJS.Signals | null,
    rawEvents: unknown[]
): RunCompletionSubmission {
    const resultRecord = extractResultRecord(rawEvents)
    const assistantText = extractAssistantText(rawEvents)
    const resultSummary = asString(resultRecord?.result) ?? assistantText

    if (signal) {
        return {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
            decision: 'BLOCKED',
            outcomeStatus: 'ABANDONED',
            summary: resultSummary ?? `Claude Code session was interrupted by signal ${signal}.`,
            reasonCode: 'CLAUDE_EXEC_SIGNAL',
            evidence: {
                exitCode: code,
                signal,
            },
        }
    }

    if (resultRecord) {
        const isError = asBoolean(resultRecord.is_error) ?? false

        return {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
            decision: isError ? 'BLOCKED' : 'DONE',
            outcomeStatus: isError ? 'BLOCKED_ENVIRONMENT' : 'COMPLETED',
            summary:
                resultSummary
                ?? (
                    isError
                        ? 'Claude Code finished with an error.'
                        : 'Claude Code session completed successfully.'
                ),
            reasonCode: isError ? 'CLAUDE_EXEC_FAILED' : undefined,
            artifactsComplete: !isError && Boolean(resultSummary),
            evidence: {
                exitCode: code,
                signal,
            },
        }
    }

    return {
        pickupLeaseVersion: bundle.pickupLeaseVersion,
        bundleSequence: bundle.bundleSequence,
        decision: code === 0 ? 'DONE' : 'BLOCKED',
        outcomeStatus: code === 0 ? 'COMPLETED' : 'BLOCKED_ENVIRONMENT',
        summary:
            resultSummary
            ?? extractLastErrorMessage(rawEvents)
            ?? (
                code === 0
                    ? 'Claude Code session completed successfully.'
                    : `Claude Code session exited with code ${code ?? -1}.`
            ),
        reasonCode: code === 0 ? undefined : 'CLAUDE_EXEC_FAILED',
        artifactsComplete: code === 0 && Boolean(resultSummary),
        evidence: {
            exitCode: code,
            signal,
        },
    }
}

async function collectLines(
    stream: Readable | null,
    sink: unknown[],
    fallbackType: 'stdout_line' | 'stderr_line',
    onEvent?: (rawEvent: unknown) => Promise<void> | void
): Promise<void> {
    if (!stream) {
        return
    }

    const reader = createInterface({
        input: stream,
        crlfDelay: Infinity,
    })

    for await (const line of reader) {
        const trimmed = line.trim()
        if (trimmed.length === 0) {
            continue
        }

        let rawEvent: unknown
        try {
            rawEvent = JSON.parse(trimmed)
        } catch {
            rawEvent = {
                type: fallbackType,
                text: line,
            }
        }

        sink.push(rawEvent)
        await onEvent?.(rawEvent)
    }
}

function buildClaudeConfigDir(options: ClaudeCliSessionRunnerOptions): string {
    return options.claudeConfigDir ?? path.join(os.tmpdir(), 'startnoow-runtime-claude')
}

export class ClaudeCliSessionRunner implements ClaudeCodeLocalExecutor {
    private readonly launcher: ClaudeCliLauncher
    private activeChild: ClaudeCliChildProcessLike | null = null

    constructor(private readonly options: ClaudeCliSessionRunnerOptions = {}) {
        this.launcher = options.launcher ?? defaultLauncher
    }

    async start(input: ClaudeCodeLocalExecutorStartInput): Promise<ClaudeCodeLocalExecutorStartResult> {
        const defaultCwd = this.options.cwd ?? process.cwd()
        const localExecutionTarget = extractLocalExecutionTarget(input.bundle)
        const cwd = resolveLocalExecutionCwd({
            defaultCwd,
            target: localExecutionTarget,
            cwdMap: this.options.cwdMap,
        })
        const claudeConfigDir = buildClaudeConfigDir(this.options)
        await mkdir(claudeConfigDir, { recursive: true })

        const command = this.options.command ?? 'claude'
        const args = buildArgs(input, this.options)
        const env: NodeJS.ProcessEnv = {
            ...process.env,
            ...this.options.env,
            ...input.materializeResult.materializedPackage.env,
            ...buildLocalExecutionEnv(localExecutionTarget),
            CLAUDE_CONFIG_DIR: claudeConfigDir,
            ...(input.materializeResult.materializedPackage.rootPath
                ? {
                    STARTNOOW_EXECUTION_PACKAGE_ROOT: input.materializeResult.materializedPackage.rootPath,
                }
                : {}),
            ...(typeof input.materializeResult.revisionMetadata?.packageHash === 'string'
                ? {
                    STARTNOOW_EXECUTION_PACKAGE_HASH: input.materializeResult.revisionMetadata.packageHash,
                }
                : {}),
            ...(typeof input.materializeResult.revisionMetadata?.packageKind === 'string'
                ? {
                    STARTNOOW_EXECUTION_PACKAGE_KIND: input.materializeResult.revisionMetadata.packageKind,
                }
                : {}),
        }

        const child = this.launcher({
            command,
            args,
            cwd,
            env,
        })
        const startedAt = new Date()
        this.activeChild = child
        const rawEvents: unknown[] = []
        const stdoutTask = collectLines(child.stdout, rawEvents, 'stdout_line', input.onRawEvent)
        const stderrTask = collectLines(child.stderr, rawEvents, 'stderr_line', input.onRawEvent)

        try {
            const closeResult = await new Promise<{
                code: number | null
                signal: NodeJS.Signals | null
            }>((resolve, reject) => {
                child.on('error', reject)
                child.on('close', (code, signal) => resolve({ code, signal }))
            })

            await Promise.all([stdoutTask, stderrTask])
            const exitEvent = buildExitEvent(closeResult.code, closeResult.signal)
            rawEvents.push(exitEvent)
            await input.onRawEvent?.(exitEvent)

            const providerSessionId = extractProviderSessionId(rawEvents)
            const logicalSessionId = resolveLogicalSessionId(input)
            const resumeToken = resolveResumeToken(input, this.options)
            const runtimeSessionId =
                providerSessionId
                    ? `${input.bundle.attemptId}:${providerSessionId}`
                    : `${input.bundle.attemptId}:claude-cli`
            const completion = buildCompletion(
                input.bundle,
                closeResult.code,
                closeResult.signal,
                rawEvents
            )
            const summaryArtifact = asString(extractResultRecord(rawEvents)?.result) ?? extractAssistantText(rawEvents)
            const artifacts = summaryArtifact
                ? [
                    {
                        type: 'RUN_SUMMARY' as const,
                        title: 'Claude Code final response',
                        content: summaryArtifact,
                    },
                ]
                : []

            return {
                runtimeSessionId,
                providerSessionId,
                startedAt,
                logicalSessionId,
                resumeToken,
                resumable: resolveResumable(input, this.options),
                rawEvents,
                artifacts,
                completion,
            }
        } finally {
            this.activeChild = null
        }
    }

    async cancel(input: { signal?: NodeJS.Signals } = {}): Promise<void> {
        const child = this.activeChild
        if (!child?.kill) {
            return
        }

        child.kill(input.signal ?? this.options.cancelSignal ?? 'SIGINT')
    }
}
