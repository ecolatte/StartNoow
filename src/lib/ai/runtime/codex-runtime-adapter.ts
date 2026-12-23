import { normalizeStoredBatchEvents, type RuntimeEventScope } from './event-mapper'
import { LocalCodingRuntimeAdapter, type LocalCodingRuntimeAdapterHandlers } from './local-coding-runtime-adapter'
import type { RuntimeAdapter } from './runtime-adapter'
import type {
    NormalizedEvent,
    RunBundle,
    RunCompletionPayload,
    RunPreflightPayload,
} from './types'

type JsonRecord = Record<string, unknown>

export interface CodexRuntimeAdapterOptions {
    scope?: RuntimeEventScope
    source?: string
}

export interface CodexRuntimeAdapterHandlers extends LocalCodingRuntimeAdapterHandlers {
    mapRawEvent?: (rawEvent: unknown) => Promise<NormalizedEvent[]> | NormalizedEvent[]
}

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function asInteger(value: unknown): number | null {
    return typeof value === 'number' && Number.isInteger(value) ? value : null
}

function toCodexSource(source?: string): string {
    return source ?? 'codex'
}

function assertCodexBundle(bundle: RunBundle): RunBundle {
    if (bundle.envelope.adapterType !== 'LOCAL_CODING') {
        throw new Error('CodexRuntimeAdapter only supports LOCAL_CODING bundles')
    }

    if (bundle.envelope.localCodingDriver !== 'CODEX') {
        throw new Error('CodexRuntimeAdapter requires bundle.envelope.localCodingDriver = CODEX')
    }

    return bundle
}

function buildBundleScope(bundle: RunBundle, source?: string): RuntimeEventScope {
    return {
        executionThreadId: bundle.envelope.executionThreadId,
        taskId: bundle.envelope.taskId,
        workspaceId: bundle.envelope.workspaceId,
        defaultSource: toCodexSource(source),
    }
}

function resolveCodexMessage(rawEvent: unknown): JsonRecord | null {
    const rawRecord = asRecord(rawEvent)
    if (!rawRecord) {
        return null
    }

    return asRecord(rawRecord.msg) ?? rawRecord
}

function resolveCodexEventId(attemptId: string, messageType: string, rawEvent: JsonRecord, message: JsonRecord): string {
    return (
        asString(rawEvent.eventId)
        ?? asString(rawEvent.id)
        ?? asString(message.eventId)
        ?? asString(message.id)
        ?? `${attemptId}:codex:${messageType}:${asString(rawEvent.sequence) ?? asString(message.sequence) ?? '1'}`
    )
}

function buildCodexNormalizedRecord(
    bundle: RunBundle,
    rawEvent: JsonRecord,
    source: string
): JsonRecord | null {
    const message = resolveCodexMessage(rawEvent)
    if (!message) {
        return null
    }

    const rawType = asString(message.type) ?? asString(rawEvent.type)
    if (!rawType) {
        return null
    }

    const text = asString(message.text) ?? asString(message.summary)
    const command = asString(message.command)
    const exitCode = asInteger(message.exit_code) ?? asInteger(message.exitCode)
    const files = Array.isArray(message.files) ? message.files : undefined
    const eventId = resolveCodexEventId(bundle.attemptId, rawType, rawEvent, message)
    const occurredAt = asString(message.occurred_at) ?? asString(rawEvent.occurred_at)

    switch (rawType) {
        case 'exec_command_begin':
            return {
                eventId,
                eventVersion: '1',
                type: 'ACTION_REQUESTED',
                stage: 'RUNNING',
                summary: text ?? (command ? `Codex started command: ${command}` : 'Codex started a command'),
                source,
                payload: {
                    command,
                    driver: 'CODEX',
                },
                occurredAt,
            }
        case 'exec_command_end':
            return {
                eventId,
                eventVersion: '1',
                type: exitCode === 0 ? 'ACTION_COMPLETED' : 'ACTION_FAILED',
                stage: 'RUNNING',
                summary:
                    text
                    ?? (
                        command
                            ? `Codex finished command: ${command}`
                            : 'Codex finished a command'
                    ),
                source,
                payload: {
                    command,
                    exitCode,
                    driver: 'CODEX',
                },
                occurredAt,
            }
        case 'apply_patch':
            return {
                eventId,
                eventVersion: '1',
                type: 'ACTION_COMPLETED',
                stage: 'RUNNING',
                summary: text ?? `Codex applied patch${files?.length ? ` to ${files.length} file(s)` : ''}.`,
                source,
                payload: {
                    files,
                    driver: 'CODEX',
                },
                occurredAt,
            }
        case 'artifact_ready':
            return {
                eventId,
                eventVersion: '1',
                type: 'ARTIFACT_READY',
                stage: 'DELIVERING',
                summary: text ?? asString(message.title) ?? 'Codex artifact is ready.',
                source,
                payload: {
                    artifactType: asString(message.artifact_type) ?? asString(message.artifactType),
                    title: asString(message.title),
                    uri: asString(message.uri),
                    driver: 'CODEX',
                },
                occurredAt,
            }
        case 'reasoning':
        case 'agent_reasoning':
            return {
                eventId,
                eventVersion: '1',
                type: 'CODEX_REASONING',
                category: 'EXECUTION_ACTIVITY',
                stage: 'RUNNING',
                source,
                projectionPolicy: 'AUDIT_ONLY',
                producerPolicy: 'CLIENT_REPORTABLE',
                summary: text ?? 'Codex reasoning update',
                payload: {
                    driver: 'CODEX',
                },
                occurredAt,
            }
        default:
            return {
                eventId,
                eventVersion: '1',
                type: `CODEX_${rawType.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
                category: 'EXECUTION_ACTIVITY',
                stage: 'RUNNING',
                source,
                projectionPolicy: 'AUDIT_ONLY',
                producerPolicy: 'CLIENT_REPORTABLE',
                summary: text ?? `Codex emitted ${rawType}`,
                payload: {
                    rawType,
                    driver: 'CODEX',
                },
                occurredAt,
            }
    }
}

export class CodexRuntimeAdapter implements RuntimeAdapter {
    readonly adapterType = 'LOCAL_CODING' as const

    private activeBundle: RunBundle | null = null
    private readonly baseAdapter: LocalCodingRuntimeAdapter

    constructor(
        private readonly options: CodexRuntimeAdapterOptions = {},
        private readonly handlers: CodexRuntimeAdapterHandlers = {}
    ) {
        this.baseAdapter = new LocalCodingRuntimeAdapter(
            {
                driver: 'CODEX',
                scope: options.scope,
                source: toCodexSource(options.source),
            },
            {
                prepareBundle: handlers.prepareBundle,
                mapPreflight: handlers.mapPreflight,
                mapCompletion: handlers.mapCompletion,
            }
        )
    }

    async prepareBundle(bundle: RunBundle): Promise<void> {
        this.activeBundle = assertCodexBundle(bundle)
        await this.baseAdapter.prepareBundle(bundle)
    }

    async mapPreflight(payload: RunPreflightPayload): Promise<NormalizedEvent[]> {
        return this.baseAdapter.mapPreflight(payload)
    }

    async mapCompletion(payload: RunCompletionPayload): Promise<NormalizedEvent[]> {
        return this.baseAdapter.mapCompletion(payload)
    }

    async mapRawEvent(rawEvent: unknown): Promise<NormalizedEvent[]> {
        if (this.handlers.mapRawEvent) {
            return this.handlers.mapRawEvent(rawEvent)
        }

        if (!this.activeBundle) {
            throw new Error('CodexRuntimeAdapter requires prepareBundle() before mapping raw events')
        }

        const rawRecord = asRecord(rawEvent)
        if (!rawRecord) {
            return []
        }

        const source = toCodexSource(this.options.source)

        if (
            asString(rawRecord.eventId)
            && asString(rawRecord.eventVersion)
            && asString(rawRecord.type)
        ) {
            return normalizeStoredBatchEvents({
                runId: this.activeBundle.runId,
                attemptId: this.activeBundle.attemptId,
                source,
                scope: buildBundleScope(this.activeBundle, source),
                events: [rawRecord],
            })
        }

        const normalizedRecord = buildCodexNormalizedRecord(this.activeBundle, rawRecord, source)
        if (!normalizedRecord) {
            return []
        }

        return normalizeStoredBatchEvents({
            runId: this.activeBundle.runId,
            attemptId: this.activeBundle.attemptId,
            source,
            scope: buildBundleScope(this.activeBundle, source),
            events: [normalizedRecord],
        })
    }
}
