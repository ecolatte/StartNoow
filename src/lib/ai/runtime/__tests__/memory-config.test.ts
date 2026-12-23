import { describe, expect, it } from 'vitest'
import {
    resolveRuntimeMemoryConfig,
    toRuntimeMemoryConfigSnapshot,
    DEFAULT_RUNTIME_MEMORY_CONFIG,
} from '../memory-config'

describe('runtime memory config', () => {
    it('uses conservative defaults when no memory policy is configured', () => {
        expect(resolveRuntimeMemoryConfig()).toEqual(DEFAULT_RUNTIME_MEMORY_CONFIG)
    })

    it('ignores memory policy overrides and keeps system defaults', () => {
        const config = resolveRuntimeMemoryConfig({
            enterpriseLibrary: false,
            userProfile: { enabled: false },
            projectManager: { enabled: false },
            semanticRetrieval: true,
            externalResponseGuard: { enabled: true },
        })

        expect(config).toEqual(DEFAULT_RUNTIME_MEMORY_CONFIG)
    })

    it('materializes a serializable runtime memory config snapshot', () => {
        const config = resolveRuntimeMemoryConfig({
            userPreference: false,
        })

        expect(toRuntimeMemoryConfigSnapshot(config)).toEqual(expect.objectContaining({
            userPreference: { enabled: true },
            externalResponseGuard: { enabled: true },
        }))
    })
})
