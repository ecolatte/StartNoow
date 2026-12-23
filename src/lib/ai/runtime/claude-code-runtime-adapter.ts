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

export interface ClaudeCodeRuntimeAdapterOptions {
    scope?: RuntimeEventScope
    source?: string
}

export interface ClaudeCodeRuntimeAdapterHandlers extends LocalCodingRuntimeAdapterHandlers {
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

function asBoolean(value: unknown): boolean | null {
    return typeof value === 'boolean' ? value : null
}

function toClaudeCodeSource(source?: string): string {
    return source ?? 'claude-code'
}

function assertClaudeCodeBundle(bundle: RunBundle): RunBundle {
    if (bundle.envelope.adapterType !== 'LOCAL_CODING') {
        throw new Error('ClaudeCodeRuntimeAdapter only supports LOCAL_CODING bundles')
    }

    if (bundle.envelope.localCodingDriver !== 'CLAUDE_CODE') {
        throw new Error('ClaudeCodeRuntimeAdapter requires bundle.envelope.localCodingDriver = CLAUDE_CODE')
    }

    return bundle
}

function buildBundleScope(bundle: RunBundle, source?: string): RuntimeEventScope {
    return {
        executionThreadId: bundle.envelope.executionThreadId,
        taskId: bundle.envelope.taskId,
        workspaceId: bundle.envelope.workspaceId,
        defaultSource: toClaudeCodeSource(source),
    }
}

function normalizeToolName(name: string | null): string {
    if (!name) {
        return 'tool'
    }

    return name.replace(/^mcp__/, '').replace(/__/g, '/')
}

function buildClaudeRawEventId(
    bundle: RunBundle,
    rawType: string,
    rawEvent: JsonRecord,
    fallbackSuffix: string
): string {
    return (
        asString(rawEvent.uuid)
        ?? asString(rawEvent.id)
        ?? `${bundle.attemptId}:claude:${rawType}:${fallbackSuffix}`
    )
}

function buildNormalizedEventRecord(
    bundle: RunBundle,
    source: string,
    record: JsonRecord
): JsonRecord | null {
    const rawType = asString(record.type)
    if (!rawType) {
        return null
    }

    if (rawType === 'system' && asString(record.subtype) === 'init') {
        return {
            eventId: buildClaudeRawEventId(bundle, rawType, record, 'init'),
            eventVersion: '1',
            type: 'ACTION_REQUESTED',
            stage: 'RUNNING',
            summary: 'Claude Code session initialized.',
            source,
            payload: {
                driver: 'CLAUDE_CODE',
                sessionId: asString(record.session_id),
                model: asString(record.model),
                permissionMode: asString(record.permissionMode),
            },
        }
    }

    if (rawType === 'assistant') {
        const message = asRecord(record.message)
        const content = Array.isArray(message?.content) ? message.content : []
        const normalizedEvents = content.flatMap<JsonRecord>((item, index) => {
            const contentRecord = asRecord(item)
            const contentType = asString(contentRecord?.type)
            if (!contentRecord || !contentType) {
                return []
            }

            if (contentType === 'tool_use') {
                const toolName = normalizeToolName(asString(contentRecord.name))
                return [{
                    eventId: buildClaudeRawEventId(bundle, rawType, record, `tool_use_${index + 1}`),
                    eventVersion: '1',
                    type: 'ACTION_REQUESTED',
                    stage: 'RUNNING',
                    summary: `Claude Code requested ${toolName}.`,
                    source,
                    payload: {
                        driver: 'CLAUDE_CODE',
                        toolName,
                        input: asRecord(contentRecord.input) ?? contentRecord.input,
                    },
                }]
            }

            if (contentType === 'tool_result') {
                const isError = asBoolean(contentRecord.is_error) ?? false
                const toolName = normalizeToolName(asString(contentRecord.tool_use_name))
                const text = asString(contentRecord.content)
                return [{
                    eventId: buildClaudeRawEventId(bundle, rawType, record, `tool_result_${index + 1}`),
                    eventVersion: '1',
                    type: isError ? 'ACTION_FAILED' : 'ACTION_COMPLETED',
                    stage: 'RUNNING',
                    summary:
                        text
                        ?? (
                            isError
                                ? `Claude Code reported a failure from ${toolName}.`
                                : `Claude Code completed ${toolName}.`
                        ),
                    source,
                    payload: {
                        driver: 'CLAUDE_CODE',
                        toolName,
                        isError,
                    },
                }]
            }

            if (contentType === 'text') {
                const text = asString(contentRecord.text)
                if (!text) {
                    return []
                }

                return [{
                    eventId: buildClaudeRawEventId(bundle, rawType, record, `text_${index + 1}`),
                    eventVersion: '1',
                    type: 'CLAUDE_ASSISTANT_MESSAGE',
                    category: 'EXECUTION_ACTIVITY',
                    stage: 'RUNNING',
                    source,
                    projectionPolicy: 'AUDIT_ONLY',
                    producerPolicy: 'CLIENT_REPORTABLE',
                    summary: text,
                    payload: {
                        driver: 'CLAUDE_CODE',
                    },
                }]
            }

            return [{
                eventId: buildClaudeRawEventId(bundle, rawType, record, `${contentType}_${index + 1}`),
                eventVersion: '1',
                type: `CLAUDE_${contentType.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
                category: 'EXECUTION_ACTIVITY',
                stage: 'RUNNING',
                source,
                projectionPolicy: 'AUDIT_ONLY',
                producerPolicy: 'CLIENT_REPORTABLE',
                summary: `Claude Code emitted ${contentType}`,
                payload: {
                    driver: 'CLAUDE_CODE',
                    contentType,
                },
            }]
        })

        if (normalizedEvents.length > 0) {
            return null
        }

        const fallbackText = asString(message?.content)
        if (!fallbackText) {
            return null
        }

        return {
            eventId: buildClaudeRawEventId(bundle, rawType, record, 'assistant'),
            eventVersion: '1',
            type: 'CLAUDE_ASSISTANT_MESSAGE',
            category: 'EXECUTION_ACTIVITY',
            stage: 'RUNNING',
            source,
            projectionPolicy: 'AUDIT_ONLY',
            producerPolicy: 'CLIENT_REPORTABLE',
            summary: fallbackText,
            payload: {
                driver: 'CLAUDE_CODE',
            },
        }
    }

    if (rawType === 'result') {
        const isError = asBoolean(record.is_error) ?? false
        const summary = asString(record.result)
        return {
            eventId: buildClaudeRawEventId(bundle, rawType, record, 'result'),
            eventVersion: '1',
            type: isError ? 'ACTION_FAILED' : 'ACTION_COMPLETED',
            stage: 'DELIVERING',
            summary:
                summary
                ?? (
                    isError
                        ? 'Claude Code finished with an error.'
                        : 'Claude Code finished successfully.'
                ),
            source,
            payload: {
                driver: 'CLAUDE_CODE',
                isError,
                subtype: asString(record.subtype),
                durationMs: record.duration_ms,
            },
        }
    }

    if (rawType === 'error') {
        return {
            eventId: buildClaudeRawEventId(bundle, rawType, record, 'error'),
            eventVersion: '1',
            type: 'ACTION_FAILED',
            stage: 'RUNNING',
            summary: asString(record.message) ?? 'Claude Code emitted an error.',
            source,
            payload: {
                driver: 'CLAUDE_CODE',
            },
        }
    }

    return {
        eventId: buildClaudeRawEventId(bundle, rawType, record, 'generic'),
        eventVersion: '1',
        type: `CLAUDE_${rawType.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
        category: 'EXECUTION_ACTIVITY',
        stage: 'RUNNING',
        source,
        projectionPolicy: 'AUDIT_ONLY',
        producerPolicy: 'CLIENT_REPORTABLE',
        summary: `Claude Code emitted ${rawType}`,
        payload: {
            driver: 'CLAUDE_CODE',
            rawType,
        },
    }
}

function buildAssistantContentEvents(
    bundle: RunBundle,
    source: string,
    record: JsonRecord
): JsonRecord[] {
    const message = asRecord(record.message)
    const content = Array.isArray(message?.content) ? message.content : []

    return content.flatMap<JsonRecord>((item, index) => {
        const contentRecord = asRecord(item)
        const contentType = asString(contentRecord?.type)
        if (!contentRecord || !contentType) {
            return []
        }

        if (contentType === 'tool_use') {
            const toolName = normalizeToolName(asString(contentRecord.name))
            return [{
                eventId: buildClaudeRawEventId(bundle, 'assistant', record, `tool_use_${index + 1}`),
                eventVersion: '1',
                type: 'ACTION_REQUESTED',
                stage: 'RUNNING',
                summary: `Claude Code requested ${toolName}.`,
                source,
                payload: {
                    driver: 'CLAUDE_CODE',
                    toolName,
                    input: asRecord(contentRecord.input) ?? contentRecord.input,
                },
            }]
        }

        if (contentType === 'tool_result') {
            const isError = asBoolean(contentRecord.is_error) ?? false
            const toolName = normalizeToolName(asString(contentRecord.tool_use_name))
            const text = asString(contentRecord.content)
            return [{
                eventId: buildClaudeRawEventId(bundle, 'assistant', record, `tool_result_${index + 1}`),
                eventVersion: '1',
                type: isError ? 'ACTION_FAILED' : 'ACTION_COMPLETED',
                stage: 'RUNNING',
                summary:
                    text
                    ?? (
                        isError
                            ? `Claude Code reported a failure from ${toolName}.`
                            : `Claude Code completed ${toolName}.`
                    ),
                source,
                payload: {
                    driver: 'CLAUDE_CODE',
                    toolName,
                    isError,
                },
            }]
        }

        if (contentType === 'text') {
            const text = asString(contentRecord.text)
            if (!text) {
                return []
            }

            return [{
                eventId: buildClaudeRawEventId(bundle, 'assistant', record, `text_${index + 1}`),
                eventVersion: '1',
                type: 'CLAUDE_ASSISTANT_MESSAGE',
                category: 'EXECUTION_ACTIVITY',
                stage: 'RUNNING',
                source,
                projectionPolicy: 'AUDIT_ONLY',
                producerPolicy: 'CLIENT_REPORTABLE',
                summary: text,
                payload: {
                    driver: 'CLAUDE_CODE',
                },
            }]
        }

        return [{
            eventId: buildClaudeRawEventId(bundle, 'assistant', record, `${contentType}_${index + 1}`),
            eventVersion: '1',
            type: `CLAUDE_${contentType.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
            category: 'EXECUTION_ACTIVITY',
            stage: 'RUNNING',
            source,
            projectionPolicy: 'AUDIT_ONLY',
            producerPolicy: 'CLIENT_REPORTABLE',
            summary: `Claude Code emitted ${contentType}`,
            payload: {
                driver: 'CLAUDE_CODE',
                contentType,
            },
        }]
    })
}

export class ClaudeCodeRuntimeAdapter implements RuntimeAdapter {
    readonly adapterType = 'LOCAL_CODING' as const

    private activeBundle: RunBundle | null = null
    private readonly baseAdapter: LocalCodingRuntimeAdapter

    constructor(
        private readonly options: ClaudeCodeRuntimeAdapterOptions = {},
        private readonly handlers: ClaudeCodeRuntimeAdapterHandlers = {}
    ) {
        this.baseAdapter = new LocalCodingRuntimeAdapter(
            {
                driver: 'CLAUDE_CODE',
                scope: options.scope,
                source: toClaudeCodeSource(options.source),
            },
            {
                prepareBundle: handlers.prepareBundle,
                mapPreflight: handlers.mapPreflight,
                mapCompletion: handlers.mapCompletion,
            }
        )
    }

    async prepareBundle(bundle: RunBundle): Promise<void> {
        this.activeBundle = assertClaudeCodeBundle(bundle)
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
            throw new Error('ClaudeCodeRuntimeAdapter requires prepareBundle() before mapping raw events')
        }

        const rawRecord = asRecord(rawEvent)
        if (!rawRecord) {
            return []
        }

        const source = toClaudeCodeSource(this.options.source)

        if (
            asString(rawRecord.eventId)
            && asString(rawRecord.eventVersion)
            && asString(rawRecord.type)
        ) {
            return normalizeStoredBatchEvents({
                runId: this.activeBundle.runId,
                attemptId: this.activeBundle.attemptId,
                source,
                scope: buildBundleScope(this.activeBundle, this.options.source),
                events: [rawRecord],
            })
        }

        const records =
            rawRecord.type === 'assistant'
                ? buildAssistantContentEvents(this.activeBundle, source, rawRecord)
                : []
        const fallbackRecord = records.length === 0
            ? buildNormalizedEventRecord(this.activeBundle, source, rawRecord)
            : null
        const normalizedRecords = fallbackRecord ? [fallbackRecord] : records
        if (normalizedRecords.length === 0) {
            return []
        }

        return normalizeStoredBatchEvents({
            runId: this.activeBundle.runId,
            attemptId: this.activeBundle.attemptId,
            source,
            scope: buildBundleScope(this.activeBundle, this.options.source),
            events: normalizedRecords,
        })
    }
}
