import {
    CanonicalRuntimeEventMapper,
    normalizeStoredBatchEvents,
    type RuntimeEventMapper,
    type RuntimeEventScope,
} from './event-mapper'
import type { RuntimeAdapter } from './runtime-adapter'
import type {
    LocalCodingDriver,
    NormalizedEvent,
    RunBundle,
    RunCompletionPayload,
    RunPreflightPayload,
} from './types'

export interface LocalCodingRuntimeAdapterHandlers {
    prepareBundle?: (bundle: RunBundle) => Promise<void> | void
    mapPreflight?: (payload: RunPreflightPayload) => Promise<NormalizedEvent[]> | NormalizedEvent[]
    mapCompletion?: (payload: RunCompletionPayload) => Promise<NormalizedEvent[]> | NormalizedEvent[]
    mapRawEvent?: (rawEvent: unknown) => Promise<NormalizedEvent[]> | NormalizedEvent[]
}

export interface LocalCodingRuntimeAdapterOptions {
    driver?: LocalCodingDriver | null
    scope?: RuntimeEventScope
    eventMapper?: RuntimeEventMapper
    source?: string
}

function assertLocalCodingBundle(
    bundle: RunBundle,
    expectedDriver?: LocalCodingDriver | null
): LocalCodingDriver {
    if (bundle.envelope.adapterType !== 'LOCAL_CODING') {
        throw new Error('LocalCodingRuntimeAdapter only supports LOCAL_CODING bundles')
    }

    const driver = bundle.envelope.localCodingDriver
    if (!driver) {
        throw new Error('LocalCodingRuntimeAdapter requires bundle.envelope.localCodingDriver')
    }

    if (expectedDriver && driver !== expectedDriver) {
        throw new Error(
            `LocalCodingRuntimeAdapter driver mismatch: expected ${expectedDriver}, got ${driver}`
        )
    }

    return driver
}

function buildBundleScope(
    bundle: RunBundle,
    fallbackScope?: RuntimeEventScope,
    source?: string
): RuntimeEventScope {
    return {
        executionThreadId: bundle.envelope.executionThreadId,
        taskId: bundle.envelope.taskId,
        workspaceId: bundle.envelope.workspaceId,
        defaultSource: source ?? fallbackScope?.defaultSource,
    }
}

export class LocalCodingRuntimeAdapter implements RuntimeAdapter {
    readonly adapterType = 'LOCAL_CODING' as const

    private activeBundle: RunBundle | null = null

    constructor(
        private readonly options: LocalCodingRuntimeAdapterOptions = {},
        private readonly handlers: LocalCodingRuntimeAdapterHandlers = {}
    ) { }

    private resolveEventMapper(): RuntimeEventMapper {
        if (this.options.eventMapper) {
            return this.options.eventMapper
        }

        if (this.activeBundle) {
            return new CanonicalRuntimeEventMapper(
                buildBundleScope(this.activeBundle, this.options.scope, this.options.source)
            )
        }

        if (this.options.scope) {
            return new CanonicalRuntimeEventMapper({
                ...this.options.scope,
                defaultSource: this.options.source ?? this.options.scope.defaultSource,
            })
        }

        throw new Error(
            'LocalCodingRuntimeAdapter requires prepareBundle() or an explicit scope before mapping events'
        )
    }

    async prepareBundle(bundle: RunBundle): Promise<void> {
        assertLocalCodingBundle(bundle, this.options.driver)
        this.activeBundle = bundle
        await this.handlers.prepareBundle?.(bundle)
    }

    async mapPreflight(payload: RunPreflightPayload): Promise<NormalizedEvent[]> {
        if (this.handlers.mapPreflight) {
            return this.handlers.mapPreflight(payload)
        }

        return this.resolveEventMapper().fromPreflight(payload)
    }

    async mapCompletion(payload: RunCompletionPayload): Promise<NormalizedEvent[]> {
        if (this.handlers.mapCompletion) {
            return this.handlers.mapCompletion(payload)
        }

        return this.resolveEventMapper().fromCompletion(payload)
    }

    async mapRawEvent(rawEvent: unknown): Promise<NormalizedEvent[]> {
        if (this.handlers.mapRawEvent) {
            return this.handlers.mapRawEvent(rawEvent)
        }

        if (!this.activeBundle) {
            throw new Error('LocalCodingRuntimeAdapter requires prepareBundle() before mapping raw events')
        }

        const driver = assertLocalCodingBundle(this.activeBundle, this.options.driver)
        const scope = buildBundleScope(this.activeBundle, this.options.scope, this.options.source)

        return normalizeStoredBatchEvents({
            runId: this.activeBundle.runId,
            attemptId: this.activeBundle.attemptId,
            source: scope.defaultSource ?? `local-coding:${driver.toLowerCase()}`,
            scope,
            events: [rawEvent],
        })
    }
}
