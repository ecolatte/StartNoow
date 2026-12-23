import { NormalizedEvent, RunBundle, RunCompletionPayload, RunPreflightPayload } from './types'

export interface RuntimeAdapter {
    readonly adapterType: RunBundle['envelope']['adapterType']
    prepareBundle(bundle: RunBundle): Promise<void>
    mapPreflight(payload: RunPreflightPayload): Promise<NormalizedEvent[]>
    mapCompletion(payload: RunCompletionPayload): Promise<NormalizedEvent[]>
    mapRawEvent(rawEvent: unknown): Promise<NormalizedEvent[]>
}
