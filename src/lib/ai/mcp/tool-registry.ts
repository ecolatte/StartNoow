import { RUNTIME_CONTRACT_VERSION } from '@/lib/ai/runtime/dispatch/constants'
import { StartNoowRuntimeMcpClient } from './http-client'
import {
    getRunBundleTool,
    listProjectsTool,
    listAssignedTasksTool,
    pickTaskRunTool,
    createAskHumanRequestTool,
    reportBlockerTool,
    reportPreflightTool,
    reportProgressTool,
    listOpenAskHumanRequestsTool,
    readContextResourceTool,
    searchContextResourcesTool,
    submitCompletionTool,
    uploadArtifactTool,
} from './tools'
import type {
    StartNoowRuntimeMcpAnyToolDefinition,
    StartNoowRuntimeMcpClientConfig,
    StartNoowRuntimeMcpToolContext,
} from './types'

export const startNoowRuntimeMcpTools: StartNoowRuntimeMcpAnyToolDefinition[] = [
    listProjectsTool,
    listAssignedTasksTool,
    pickTaskRunTool,
    getRunBundleTool,
    readContextResourceTool,
    searchContextResourcesTool,
    createAskHumanRequestTool,
    listOpenAskHumanRequestsTool,
    reportPreflightTool,
    reportProgressTool,
    reportBlockerTool,
    uploadArtifactTool,
    submitCompletionTool,
]

export function createStartNoowRuntimeMcpToolContext(
    config: StartNoowRuntimeMcpClientConfig
): StartNoowRuntimeMcpToolContext {
    return {
        client: new StartNoowRuntimeMcpClient(config),
        workspaceId: config.workspaceId,
        contractVersion: config.contractVersion ?? RUNTIME_CONTRACT_VERSION,
        pickupSource: config.pickupSource,
        pickupClient: config.pickupClient,
        state: {
            activeBundles: new Map(),
        },
    }
}

export function getStartNoowRuntimeMcpTool(name: string): StartNoowRuntimeMcpAnyToolDefinition | undefined {
    return startNoowRuntimeMcpTools.find(tool => tool.name === name)
}

export function listStartNoowRuntimeMcpToolNames(): string[] {
    return startNoowRuntimeMcpTools.map(tool => tool.name)
}
