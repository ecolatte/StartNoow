import { PickupLease, RunBundle, RunEnvelope } from './types'

export interface RunBundleAssemblerInput {
    envelope: RunEnvelope
    lease: PickupLease
    bundleSequence: number
}

export interface RunBundleAssembler {
    assemble(input: RunBundleAssemblerInput): Promise<RunBundle>
}
