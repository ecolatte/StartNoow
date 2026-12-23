import type { Guardian, GuardianInput } from './guardian'
import type { GuardianDecision } from './types'
import { resolveCapabilityBundle, resolveGuardianMode } from './capability-bundle-resolver'

export class RuntimePolicyGuardian implements Guardian {
    async evaluate(input: GuardianInput): Promise<GuardianDecision> {
        const resolved = resolveCapabilityBundle(
            input.envelope.permissionPreset,
            input.requestedCapabilities
        )

        return {
            allowed: true,
            mode: resolveGuardianMode(resolved.normalizedPreset, input.requestedCapabilities),
            reasonCode: resolved.reasonCode ?? null,
            summary: resolved.summary,
            capabilityBundle: resolved.capabilityBundle,
        }
    }
}
