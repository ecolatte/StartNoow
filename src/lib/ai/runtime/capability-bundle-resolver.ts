import {
    type CapabilityBundle,
    type GuardianDecision,
} from './types'
import {
    type PermissionPreset,
    normalizePermissionPreset,
} from './permission-preset'

const CAPABILITY_BUNDLE_PRESETS: Record<PermissionPreset, CapabilityBundle> = {
    ALL_OPEN: {
        fileReadScope: 'REPO_ONLY',
        fileWriteScope: 'REPO_ONLY',
        allowedCommandProfiles: ['analyze', 'edit', 'install', 'build', 'test', 'git-local'],
        blockedCommandProfiles: ['git-remote-write', 'deploy', 'system-sensitive'],
        networkProfiles: ['repo-default', 'language-registries', 'git-hosts'],
        allowLocalBranchDelivery: true,
        allowPatchArtifactDelivery: true,
        allowRemotePush: false,
        secretScopes: ['project-default'],
        installDependencies: true,
        runBuildCommands: true,
        runTestCommands: true,
    },
    RECOMMENDED: {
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
    CONSERVATIVE: {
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
    },
}

function intersectProfiles(base: string[], requested: string[]): string[] {
    const requestedSet = new Set(requested)
    return base.filter(profile => requestedSet.has(profile))
}

function mergeCapabilityBundles(base: CapabilityBundle, requestedCapabilities?: CapabilityBundle | null): CapabilityBundle {
    if (!requestedCapabilities) {
        return base
    }

    const blockedCommandProfiles = Array.from(
        new Set([
            ...base.blockedCommandProfiles,
            ...requestedCapabilities.blockedCommandProfiles,
        ])
    )
    const blockedProfileSet = new Set(blockedCommandProfiles)

    return {
        fileReadScope: base.fileReadScope,
        fileWriteScope:
            requestedCapabilities.fileWriteScope === 'REPO_LIMITED'
                ? 'REPO_LIMITED'
                : base.fileWriteScope,
        allowedCommandProfiles: intersectProfiles(
            base.allowedCommandProfiles,
            requestedCapabilities.allowedCommandProfiles
        ).filter(profile => !blockedProfileSet.has(profile)),
        blockedCommandProfiles,
        networkProfiles: intersectProfiles(base.networkProfiles, requestedCapabilities.networkProfiles),
        allowLocalBranchDelivery: base.allowLocalBranchDelivery && requestedCapabilities.allowLocalBranchDelivery,
        allowPatchArtifactDelivery: base.allowPatchArtifactDelivery && requestedCapabilities.allowPatchArtifactDelivery,
        allowRemotePush: base.allowRemotePush && requestedCapabilities.allowRemotePush,
        secretScopes: intersectProfiles(base.secretScopes, requestedCapabilities.secretScopes),
        installDependencies: base.installDependencies && requestedCapabilities.installDependencies,
        runBuildCommands: base.runBuildCommands && requestedCapabilities.runBuildCommands,
        runTestCommands: base.runTestCommands && requestedCapabilities.runTestCommands,
    }
}

export function resolveCapabilityBundle(
    permissionPreset?: string | null,
    requestedCapabilities?: CapabilityBundle | null
): {
    normalizedPreset: PermissionPreset
    capabilityBundle: CapabilityBundle
    reasonCode?: string | null
    summary: string
} {
    const normalized = normalizePermissionPreset(permissionPreset)
    const capabilityBundle = mergeCapabilityBundles(
        CAPABILITY_BUNDLE_PRESETS[normalized.preset],
        requestedCapabilities
    )

    return {
        normalizedPreset: normalized.preset,
        capabilityBundle,
        reasonCode: normalized.reasonCode ?? null,
        summary: normalized.summary,
    }
}

export function resolveGuardianMode(
    normalizedPreset: PermissionPreset,
    requestedCapabilities?: CapabilityBundle | null
): GuardianDecision['mode'] {
    if (normalizedPreset === 'ALL_OPEN' && !requestedCapabilities) {
        return 'ALLOW'
    }

    return 'ALLOW_WITH_GUARDRAILS'
}
