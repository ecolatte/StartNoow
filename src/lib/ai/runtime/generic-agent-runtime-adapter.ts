import type { RuntimeAdapter } from './runtime-adapter'
import type {
    NormalizedEvent,
    RunBundle,
    RunCompletionPayload,
    RunPreflightPayload,
} from './types'

export interface GenericAgentRuntimeAdapterHandlers {
    prepareBundle?: (bundle: RunBundle) => Promise<void> | void
    mapPreflight?: (payload: RunPreflightPayload) => Promise<NormalizedEvent[]> | NormalizedEvent[]
    mapCompletion?: (payload: RunCompletionPayload) => Promise<NormalizedEvent[]> | NormalizedEvent[]
    mapRawEvent?: (rawEvent: unknown) => Promise<NormalizedEvent[]> | NormalizedEvent[]
}

export class GenericAgentRuntimeAdapter implements RuntimeAdapter {
    readonly adapterType = 'GENERIC_AGENT' as const

    constructor(private readonly handlers: GenericAgentRuntimeAdapterHandlers = {}) { }

    async prepareBundle(bundle: RunBundle): Promise<void> {
        await this.handlers.prepareBundle?.(bundle)
    }

    async mapPreflight(payload: RunPreflightPayload): Promise<NormalizedEvent[]> {
        return this.handlers.mapPreflight?.(payload) ?? []
    }

    async mapCompletion(payload: RunCompletionPayload): Promise<NormalizedEvent[]> {
        return this.handlers.mapCompletion?.(payload) ?? []
    }

    async mapRawEvent(rawEvent: unknown): Promise<NormalizedEvent[]> {
        return this.handlers.mapRawEvent?.(rawEvent) ?? []
    }
}
