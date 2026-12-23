import os from 'os'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { RUNTIME_CONTRACT_VERSION } from '@/lib/ai/runtime/dispatch/constants'
import { PickupClientSchema } from '@/lib/ai/runtime/payload-schemas'
import { StartNoowRuntimeMcpApiError } from './http-client'
import { createStartNoowRuntimeMcpToolContext, startNoowRuntimeMcpTools } from './tool-registry'
import type { StartNoowRuntimeMcpClientConfig, StartNoowRuntimeMcpToolContext } from './types'

const STARTNOOW_RUNTIME_MCP_VERSION = '0.4.0'

function formatToolError(error: unknown): string {
    if (error instanceof StartNoowRuntimeMcpApiError) {
        return [
            `StartNoow runtime request failed: ${error.message}`,
            `status=${error.status}`,
            error.details ? `details=${JSON.stringify(error.details)}` : null,
        ]
            .filter(Boolean)
            .join('\n')
    }

    if (error instanceof Error) {
        return error.message
    }

    return String(error)
}

function toStructuredContent(value: unknown): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value as Record<string, unknown>
    }

    return {
        value,
    }
}

function buildInstructions(): string {
    return [
        'Follow the canonical StartNoow Runtime order:',
        '1. list_assigned_tasks',
        '2. pick_task_run',
        '3. get_run_bundle',
        '4. report_preflight',
        '5. report_progress / report_blocker / upload_artifact',
        '6. submit_completion',
        'After get_run_bundle, obey capabilityBundle and guardianDecisionMode before taking any local action.',
        'Do not skip preflight and do not submit completion after the active pickup lease has gone stale.',
    ].join('\n')
}

export function createStartNoowRuntimeMcpServer(config: StartNoowRuntimeMcpClientConfig): {
    server: McpServer
    context: StartNoowRuntimeMcpToolContext
} {
    const context = createStartNoowRuntimeMcpToolContext(config)
    const server = new McpServer(
        {
            name: 'startnoow-runtime-mcp',
            version: STARTNOOW_RUNTIME_MCP_VERSION,
        },
        {
            capabilities: {
                tools: {},
            },
            instructions: buildInstructions(),
        }
    )

    for (const tool of startNoowRuntimeMcpTools) {
        server.registerTool(
            tool.name,
            {
                description: tool.description,
                inputSchema: tool.inputSchema,
                outputSchema: tool.outputSchema,
            },
            async (input: unknown) => {
                try {
                    const output = await tool.execute(input as never, context)

                    return {
                        content: [
                            {
                                type: 'text' as const,
                                text: tool.summarize?.(output, input as never, context) ?? JSON.stringify(output, null, 2),
                            },
                        ],
                        structuredContent: toStructuredContent(output),
                    }
                } catch (error) {
                    return {
                        isError: true,
                        content: [
                            {
                                type: 'text' as const,
                                text: formatToolError(error),
                            },
                        ],
                    }
                }
            }
        )
    }

    return {
        server,
        context,
    }
}

export async function runStartNoowRuntimeMcpServer(
    config: StartNoowRuntimeMcpClientConfig
): Promise<McpServer> {
    const { server } = createStartNoowRuntimeMcpServer(config)
    const transport = new StdioServerTransport()
    await server.connect(transport)
    return server
}

export function loadStartNoowRuntimeMcpConfigFromEnv(
    env: NodeJS.ProcessEnv = process.env
): StartNoowRuntimeMcpClientConfig {
    const localAccessToken = env.STARTNOOW_LOCAL_ACCESS_TOKEN?.trim()
    const workspaceId = env.STARTNOOW_WORKSPACE_ID?.trim()

    if (!localAccessToken) {
        throw new Error('STARTNOOW_LOCAL_ACCESS_TOKEN is required')
    }

    if (!workspaceId) {
        throw new Error('STARTNOOW_WORKSPACE_ID is required')
    }

    const hostLabel = env.STARTNOOW_RUNTIME_HOST_LABEL?.trim() || os.hostname()
    const pickupClient = PickupClientSchema.parse({
        tool: env.STARTNOOW_RUNTIME_TOOL?.trim() || 'compatible_local_agent',
        clientId: env.STARTNOOW_RUNTIME_CLIENT_ID?.trim() || `${hostLabel}:${process.pid}`,
        clientVersion:
            env.STARTNOOW_RUNTIME_CLIENT_VERSION?.trim()
            || `startnoow-runtime-mcp/${STARTNOOW_RUNTIME_MCP_VERSION}`,
        skillVersion: env.STARTNOOW_RUNTIME_SKILL_VERSION?.trim() || undefined,
        hostLabel,
        os: env.STARTNOOW_RUNTIME_OS?.trim() || process.platform,
    })

    return {
        baseUrl: env.STARTNOOW_BASE_URL?.trim() || 'http://127.0.0.1:3000',
        localAccessToken,
        workspaceId,
        contractVersion: env.STARTNOOW_RUNTIME_CONTRACT_VERSION?.trim() || RUNTIME_CONTRACT_VERSION,
        pickupSource: env.STARTNOOW_PICKUP_SOURCE?.trim() || 'startnoow_runtime_mcp',
        pickupClient,
    }
}
