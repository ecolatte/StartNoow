import { CapabilityBundle, GuardianDecision, RunEnvelope } from './types'

export interface GuardianInput {
    envelope: RunEnvelope
    requestedCapabilities?: CapabilityBundle | null
}

export interface Guardian {
    evaluate(input: GuardianInput): Promise<GuardianDecision>
}
