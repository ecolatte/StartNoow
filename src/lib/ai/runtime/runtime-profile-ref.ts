import type { RuntimeProfileRef } from './types'

export interface RuntimeProfileRefRecord {
    id: string
    code?: string | null
    executionPlane: string
    hostType: string
    adapterType: string
    localCodingDriver?: string | null
    dispatchMode?: string | null
    readinessMode?: string | null
}

export function toRuntimeProfileRef(runtimeProfile: RuntimeProfileRefRecord): RuntimeProfileRef {
    return {
        id: runtimeProfile.id,
        code: runtimeProfile.code,
        executionPlane: runtimeProfile.executionPlane as RuntimeProfileRef['executionPlane'],
        hostType: runtimeProfile.hostType as RuntimeProfileRef['hostType'],
        adapterType: runtimeProfile.adapterType as RuntimeProfileRef['adapterType'],
        localCodingDriver: runtimeProfile.localCodingDriver as RuntimeProfileRef['localCodingDriver'],
        dispatchMode: (runtimeProfile.dispatchMode ?? 'USER_MANUAL_MCP') as RuntimeProfileRef['dispatchMode'],
        readinessMode: (runtimeProfile.readinessMode ?? 'LOCAL_MANUAL_CHECK') as RuntimeProfileRef['readinessMode'],
    }
}
