export type RuntimeMemoryConfig = {
    enterpriseLibrary: {
        enabled: boolean
    }
    userProfile: {
        enabled: boolean
    }
    userPreference: {
        enabled: boolean
    }
    projectManager: {
        enabled: boolean
    }
    semanticRetrieval: {
        enabled: boolean
    }
    externalResponseGuard: {
        enabled: boolean
    }
}

export const DEFAULT_RUNTIME_MEMORY_CONFIG: RuntimeMemoryConfig = {
    enterpriseLibrary: {
        enabled: true,
    },
    userProfile: {
        enabled: true,
    },
    userPreference: {
        enabled: true,
    },
    projectManager: {
        enabled: true,
    },
    semanticRetrieval: {
        enabled: true,
    },
    externalResponseGuard: {
        enabled: true,
    },
}

export function resolveRuntimeMemoryConfig(_policy?: unknown): RuntimeMemoryConfig {
    return DEFAULT_RUNTIME_MEMORY_CONFIG
}

export function toRuntimeMemoryConfigSnapshot(config: RuntimeMemoryConfig): Record<string, unknown> {
    return {
        enterpriseLibrary: config.enterpriseLibrary,
        userProfile: config.userProfile,
        userPreference: config.userPreference,
        projectManager: config.projectManager,
        semanticRetrieval: config.semanticRetrieval,
        externalResponseGuard: config.externalResponseGuard,
    }
}
