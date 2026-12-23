import { loadStartNoowRuntimeMcpConfigFromEnv, runStartNoowRuntimeMcpServer } from '@/lib/ai/mcp'

async function main(): Promise<void> {
    const config = loadStartNoowRuntimeMcpConfigFromEnv()
    await runStartNoowRuntimeMcpServer(config)
}

main().catch(error => {
    console.error('[StartNoow MCP] failed to start runtime MCP server', error)
    process.exit(1)
})
