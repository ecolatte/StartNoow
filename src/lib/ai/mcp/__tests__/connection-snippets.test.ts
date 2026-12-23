import { describe, expect, it } from 'vitest'
import { buildStartNoowConnectionSnippets } from '../connection-snippets'

describe('buildStartNoowConnectionSnippets', () => {
    it('builds reusable command snippets with a token placeholder by default', () => {
        const snippets = buildStartNoowConnectionSnippets({
            baseUrl: 'http://127.0.0.1:3000',
            workspaceId: 'workspace_1',
        })

        expect(snippets.commonEnv).toContain("export STARTNOOW_BASE_URL='http://127.0.0.1:3000'")
        expect(snippets.commonEnv).toContain("export STARTNOOW_WORKSPACE_ID='workspace_1'")
        expect(snippets.commonEnv).toContain("export STARTNOOW_LOCAL_ACCESS_TOKEN='<paste-local-access-token>'")
        expect(snippets.claudeCodeMcp).toContain("export STARTNOOW_RUNTIME_TOOL='claude_code'")
        expect(snippets.claudeCodeMcp).toContain('node --import tsx scripts/startnoow-runtime-mcp.ts')
        expect(snippets.claudeCodeWorker).toContain('node --import tsx scripts/startnoow-runtime-claude.ts --worker --verbose')
        expect(snippets.codexMcpInstall).toContain('export STARTNOOW_REPO_ROOT="$(pwd)"')
        expect(snippets.codexMcpInstall).toContain('codex mcp add startnoow-local')
        expect(snippets.codexMcpInstall).toContain('-- /bin/zsh -f -c "cd \\"$STARTNOOW_REPO_ROOT\\" && exec node --import tsx scripts/startnoow-runtime-mcp.ts"')
        expect(snippets.codexWorker).toContain('node --import tsx scripts/startnoow-runtime-codex.ts --worker --verbose')
        expect(snippets.codexOneShotList).toContain('node --import tsx scripts/startnoow-runtime-codex.ts --list')
    })

    it('embeds the issued token when one is provided', () => {
        const snippets = buildStartNoowConnectionSnippets({
            baseUrl: 'https://startnoow.example.com',
            workspaceId: 'workspace_2',
            localAccessToken: "tok_'abc'",
        })

        expect(snippets.commonEnv).toContain("export STARTNOOW_LOCAL_ACCESS_TOKEN='tok_'\\''abc'\\'''")
    })
})
