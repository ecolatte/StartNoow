import { describe, expect, it } from 'vitest'
import { RuntimePolicyGuardian } from '../runtime-policy-guardian'

describe('RuntimePolicyGuardian', () => {
    it('maps recommended permission presets into guarded capability bundles', async () => {
        const guardian = new RuntimePolicyGuardian()
        const decision = await guardian.evaluate({
            envelope: {
                permissionPreset: 'RECOMMENDED',
            } as never,
            requestedCapabilities: null,
        })

        expect(decision).toEqual({
            allowed: true,
            mode: 'ALLOW_WITH_GUARDRAILS',
            reasonCode: null,
            summary: 'Runtime guardian applied recommended execution guardrails.',
            capabilityBundle: {
                fileReadScope: 'REPO_ONLY',
                fileWriteScope: 'REPO_ONLY',
                allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
                blockedCommandProfiles: ['build-heavy', 'git-remote-write', 'deploy', 'system-sensitive'],
                networkProfiles: ['repo-default', 'selected-registries'],
                allowLocalBranchDelivery: true,
                allowPatchArtifactDelivery: true,
                allowRemotePush: false,
                secretScopes: ['project-default'],
                installDependencies: true,
                runBuildCommands: false,
                runTestCommands: true,
            },
        })
    })

    it('defaults missing permission presets to recommended guardrails', async () => {
        const guardian = new RuntimePolicyGuardian()
        const decision = await guardian.evaluate({
            envelope: {
                permissionPreset: null,
            } as never,
            requestedCapabilities: null,
        })

        expect(decision.mode).toBe('ALLOW_WITH_GUARDRAILS')
        expect(decision.capabilityBundle).toEqual({
            fileReadScope: 'REPO_ONLY',
            fileWriteScope: 'REPO_ONLY',
            allowedCommandProfiles: ['analyze', 'edit', 'test', 'git-local'],
            blockedCommandProfiles: ['build-heavy', 'git-remote-write', 'deploy', 'system-sensitive'],
            networkProfiles: ['repo-default', 'selected-registries'],
            allowLocalBranchDelivery: true,
            allowPatchArtifactDelivery: true,
            allowRemotePush: false,
            secretScopes: ['project-default'],
            installDependencies: true,
            runBuildCommands: false,
            runTestCommands: true,
        })
    })

    it('falls back unknown presets to conservative guardrails instead of reopening capabilities', async () => {
        const guardian = new RuntimePolicyGuardian()
        const decision = await guardian.evaluate({
            envelope: {
                permissionPreset: 'CUSTOM_EXPERIMENT',
            } as never,
            requestedCapabilities: null,
        })

        expect(decision.allowed).toBe(true)
        expect(decision.mode).toBe('ALLOW_WITH_GUARDRAILS')
        expect(decision.reasonCode).toBe('UNKNOWN_PERMISSION_PRESET_FALLBACK')
        expect(decision.summary).toBe('Unknown permission preset "CUSTOM_EXPERIMENT" fell back to conservative guardrails.')
        expect(decision.capabilityBundle).toEqual({
            fileReadScope: 'REPO_ONLY',
            fileWriteScope: 'REPO_LIMITED',
            allowedCommandProfiles: ['analyze', 'edit-light', 'lint-light'],
            blockedCommandProfiles: ['install', 'build', 'test', 'git-local', 'git-remote-write', 'deploy', 'system-sensitive'],
            networkProfiles: ['none'],
            allowLocalBranchDelivery: false,
            allowPatchArtifactDelivery: true,
            allowRemotePush: false,
            secretScopes: [],
            installDependencies: false,
            runBuildCommands: false,
            runTestCommands: false,
        })
    })
})
