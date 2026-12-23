import { mkdir, readFile, rm } from 'fs/promises'
import os from 'os'
import path from 'path'
import { spawn } from 'child_process'
import { createInterface } from 'readline'
import type { Readable, Writable } from 'stream'
import type { RunBundleResponse } from '@/lib/ai/runtime/payload-schemas'
import type { CodexMaterializedRun } from '@/lib/ai/runtime/codex-tool-runtime'
import type { RunBundle } from '@/lib/ai/runtime/types'
import type { RunCompletionSubmission } from '@/lib/ai/runtime/task-execution-orchestrator'
import { buildExecutionReadyTaskPacketPromptSection } from '@/lib/ai/runtime/execution-ready-task-packet-brief'
import {
    buildLocalExecutionEnv,
    extractLocalExecutionTarget,
    resolveLocalExecutionCwd,
} from './local-project-routing'
import type { CodexLocalExecutor, CodexLocalExecutorStartInput, CodexLocalExecutorStartResult } from './codex-local-execution-bridge'

type JsonRecord = Record<string, unknown>

type CloseHandler = (code: number | null, signal: NodeJS.Signals | null) => void
type ErrorHandler = (error: Error) => void

export interface CodexCliChildProcessLike {
    stdout: Readable | null
    stderr: Readable | null
    stdin: Writable | null
    kill?(signal?: NodeJS.Signals | number): boolean
    on(event: 'close', listener: CloseHandler): this
    on(event: 'error', listener: ErrorHandler): this
}

export interface CodexCliLaunchInput {
    command: string
    args: string[]
    cwd: string
    env: NodeJS.ProcessEnv
}

export type CodexCliLauncher = (input: CodexCliLaunchInput) => CodexCliChildProcessLike

export interface CodexCliSessionRunnerOptions {
    command?: string
    cwd?: string
    cwdMap?: Record<string, string>
    sandbox?: 'read-only' | 'workspace-write' | 'danger-full-access'
    profile?: string
    model?: string
    codexHomeDir?: string
    outputDir?: string
    additionalWritableRoots?: string[]
    configOverrides?: string[]
    extraArgs?: string[]
    env?: NodeJS.ProcessEnv
    ephemeral?: boolean
    ignoreUserConfig?: boolean
    skipGitRepoCheck?: boolean
    cancelSignal?: NodeJS.Signals
    launcher?: CodexCliLauncher
    promptBuilder?: (run: CodexMaterializedRun, bundle: RunBundle, bundleResponse: RunBundleResponse) => string
}

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function stableJson(value: unknown): string | null {
    if (value === undefined || value === null) {
        return null
    }

    return JSON.stringify(value, null, 2)
}

function resolvePackageMetadataPath(
    input: CodexLocalExecutorStartInput,
    key: 'entryFile' | 'settingsFile'
): string | null {
    const relativePath = asString(input.materializeResult.hostPackage.metadata[key])
    if (!relativePath) {
        return null
    }

    return relativePath
}

function resolvePackageFileContent(
    input: CodexLocalExecutorStartInput,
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

function resolveCodexExecPrompt(
    input: CodexLocalExecutorStartInput,
    options: CodexCliSessionRunnerOptions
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

    return buildCodexExecPrompt(input.materializedRun)
}

function buildPromptSections(run: CodexMaterializedRun): string[] {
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
            '- Work inside the current repository and avoid bypassing StartNoow MCP guardrails.',
            '- End with a concise final response suitable for a RUN_SUMMARY artifact.',
        ].join('\n')
    )

    return sections
}

export function buildCodexExecPrompt(run: CodexMaterializedRun): string {
    return buildPromptSections(run).join('\n\n')
}

function buildOutputLastMessagePath(run: CodexMaterializedRun, outputDir?: string): string {
    const baseDir = outputDir ?? path.join(os.tmpdir(), 'startnoow-runtime-codex')
    return path.join(baseDir, `${run.target.attemptId}-last-message.txt`)
}

function defaultLauncher(input: CodexCliLaunchInput): CodexCliChildProcessLike {
    return spawn(input.command, input.args, {
        cwd: input.cwd,
        env: input.env,
        stdio: ['pipe', 'pipe', 'pipe'],
    })
}

function buildArgs(
    input: CodexLocalExecutorStartInput,
    outputLastMessagePath: string,
    options: CodexCliSessionRunnerOptions
): string[] {
    const defaultCwd = options.cwd ?? process.cwd()
    const cwd = resolveLocalExecutionCwd({
        defaultCwd,
        target: extractLocalExecutionTarget(input.bundle),
        cwdMap: options.cwdMap,
    })
    const args = [
        'exec',
        '--json',
        '--color',
        'never',
        '--output-last-message',
        outputLastMessagePath,
        '--sandbox',
        options.sandbox ?? 'workspace-write',
        '-C',
        cwd,
    ]

    if (options.ephemeral) {
        args.push('--ephemeral')
    }

    if (options.ignoreUserConfig) {
        args.push('--ignore-user-config')
    }

    if (options.skipGitRepoCheck) {
        args.push('--skip-git-repo-check')
    }

    if (options.profile) {
        args.push('--profile', options.profile)
    }

    if (options.model) {
        args.push('--model', options.model)
    }

    for (const root of options.additionalWritableRoots ?? []) {
        args.push('--add-dir', root)
    }

    for (const override of options.configOverrides ?? []) {
        args.push('--config', override)
    }

    for (const extraArg of options.extraArgs ?? []) {
        args.push(extraArg)
    }

    for (const cliArg of input.materializeResult.materializedPackage.cliArgs) {
        args.push(cliArg)
    }

    args.push('-')

    return args
}

function extractProviderSessionId(rawEvents: unknown[]): string | null {
    for (const rawEvent of rawEvents) {
        const record = asRecord(rawEvent)
        if (!record) {
            continue
        }

        if (record.type === 'thread.started') {
            return asString(record.thread_id)
        }
    }

    return null
}

function resolveLogicalSessionId(input: CodexLocalExecutorStartInput): string {
    return asString(input.materializeResult.ir.session.logicalSessionId)
        ?? input.bundle.envelope.executionThreadId
}

function resolveResumeToken(input: CodexLocalExecutorStartInput): string | null {
    return asString(input.materializeResult.ir.session.resumeToken)
}

function resolveResumable(options: CodexCliSessionRunnerOptions): boolean {
    return options.ephemeral !== true
}

function extractLastErrorMessage(rawEvents: unknown[]): string | null {
    for (let index = rawEvents.length - 1; index >= 0; index -= 1) {
        const record = asRecord(rawEvents[index])
        if (!record) {
            continue
        }

        if (record.type === 'error') {
            return asString(record.message)
        }

        if (record.type === 'turn.failed') {
            const errorRecord = asRecord(record.error)
            const message = asString(errorRecord?.message)
            if (message) {
                return message
            }
        }

        if (record.type === 'stderr_line') {
            const message = asString(record.text)
            if (message) {
                return message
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
                ? `Codex session exited with signal ${signal}`
                : `Codex session exited with code ${code ?? -1}`,
    }
}

async function readLastMessage(outputLastMessagePath: string): Promise<string | null> {
    try {
        const content = await readFile(outputLastMessagePath, 'utf8')
        const trimmed = content.trim()
        return trimmed.length > 0 ? trimmed : null
    } catch {
        return null
    }
}

function buildCompletion(
    bundle: RunBundle,
    code: number | null,
    signal: NodeJS.Signals | null,
    lastMessage: string | null,
    rawEvents: unknown[]
): RunCompletionSubmission {
    if (code === 0 && !signal) {
        return {
            pickupLeaseVersion: bundle.pickupLeaseVersion,
            bundleSequence: bundle.bundleSequence,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            summary: lastMessage ?? 'Codex session completed successfully.',
            artifactsComplete: Boolean(lastMessage),
        }
    }

    const errorMessage = extractLastErrorMessage(rawEvents)
    const summary =
        lastMessage
        ?? errorMessage
        ?? (
            signal
                ? `Codex session was interrupted by signal ${signal}.`
                : `Codex session exited with code ${code ?? -1}.`
        )

    return {
        pickupLeaseVersion: bundle.pickupLeaseVersion,
        bundleSequence: bundle.bundleSequence,
        decision: 'BLOCKED',
        outcomeStatus: signal ? 'ABANDONED' : 'BLOCKED_ENVIRONMENT',
        summary,
        reasonCode: signal ? 'CODEX_EXEC_SIGNAL' : 'CODEX_EXEC_FAILED',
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

export class CodexCliSessionRunner implements CodexLocalExecutor {
    private readonly launcher: CodexCliLauncher
    private activeChild: CodexCliChildProcessLike | null = null

    constructor(private readonly options: CodexCliSessionRunnerOptions = {}) {
        this.launcher = options.launcher ?? defaultLauncher
    }

    async start(input: CodexLocalExecutorStartInput): Promise<CodexLocalExecutorStartResult> {
        const defaultCwd = this.options.cwd ?? process.cwd()
        const localExecutionTarget = extractLocalExecutionTarget(input.bundle)
        const cwd = resolveLocalExecutionCwd({
            defaultCwd,
            target: localExecutionTarget,
            cwdMap: this.options.cwdMap,
        })
        const outputLastMessagePath = buildOutputLastMessagePath(
            input.materializedRun,
            this.options.outputDir
        )
        await mkdir(path.dirname(outputLastMessagePath), { recursive: true })

        const command = this.options.command ?? 'codex'
        const args = buildArgs(input, outputLastMessagePath, this.options)
        const prompt = resolveCodexExecPrompt(input, this.options)
        const env: NodeJS.ProcessEnv = {
            ...process.env,
            ...this.options.env,
            ...input.materializeResult.materializedPackage.env,
            ...buildLocalExecutionEnv(localExecutionTarget),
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

        if (this.options.codexHomeDir) {
            env.CODEX_HOME = this.options.codexHomeDir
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
                child.stdin?.end(prompt)
            })

            await Promise.all([stdoutTask, stderrTask])
            const exitEvent = buildExitEvent(closeResult.code, closeResult.signal)
            rawEvents.push(exitEvent)
            await input.onRawEvent?.(exitEvent)

            const providerSessionId = extractProviderSessionId(rawEvents)
            const logicalSessionId = resolveLogicalSessionId(input)
            const resumeToken = resolveResumeToken(input)
            const runtimeSessionId =
                providerSessionId
                    ? `${input.bundle.attemptId}:${providerSessionId}`
                    : `${input.bundle.attemptId}:codex-cli`
            const lastMessage = await readLastMessage(outputLastMessagePath)
            const completion = buildCompletion(
                input.bundle,
                closeResult.code,
                closeResult.signal,
                lastMessage,
                rawEvents
            )
            const artifacts = lastMessage
                ? [
                    {
                        type: 'RUN_SUMMARY' as const,
                        title: 'Codex final response',
                        content: lastMessage,
                    },
                ]
                : []

            await rm(outputLastMessagePath, { force: true }).catch(() => undefined)

            return {
                runtimeSessionId,
                providerSessionId,
                startedAt,
                logicalSessionId,
                resumeToken,
                resumable: resolveResumable(this.options),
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
