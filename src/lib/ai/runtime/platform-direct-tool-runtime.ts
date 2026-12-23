import type { ToolRuntime } from './tool-runtime'
import type { RunBundle } from './types'

export interface PlatformDirectToolRuntimeHandlers {
    materialize?: (bundle: RunBundle) => Promise<void> | void
}

function assertPlatformDirectBundle(bundle: RunBundle) {
    if (bundle.envelope.dispatchMode !== 'PLATFORM_DIRECT') {
        throw new Error('PlatformDirectToolRuntime only supports PLATFORM_DIRECT bundles')
    }

    if (bundle.envelope.hostType !== 'PLATFORM_HOST') {
        throw new Error('PlatformDirectToolRuntime only supports PLATFORM_HOST bundles')
    }
}

export class PlatformDirectToolRuntime implements ToolRuntime {
    constructor(private readonly handlers: PlatformDirectToolRuntimeHandlers = {}) { }

    async materialize(bundle: RunBundle): Promise<void> {
        assertPlatformDirectBundle(bundle)
        await this.handlers.materialize?.(bundle)
    }
}
