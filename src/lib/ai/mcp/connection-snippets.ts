function quoteShellValue(value: string): string {
    return `'${value.replace(/'/g, `'\\''`)}'`
}

export interface StartNoowConnectionSnippetInput {
    baseUrl: string
    workspaceId: string
    localAccessToken?: string | null
}

export interface StartNoowConnectionSnippets {
    commonEnv: string
    claudeCodeMcp: string
    claudeCodeWorker: string
    codexMcpInstall: string
    codexWorker: string
    codexOneShotList: string
}

export function buildStartNoowConnectionSnippets(
    input: StartNoowConnectionSnippetInput
): StartNoowConnectionSnippets {
    const tokenValue = input.localAccessToken?.trim() || '<paste-local-access-token>'
    const repoRootEnv = 'export STARTNOOW_REPO_ROOT="$(pwd)"'
    const commonEnv = [
        `export STARTNOOW_BASE_URL=${quoteShellValue(input.baseUrl)}`,
        `export STARTNOOW_WORKSPACE_ID=${quoteShellValue(input.workspaceId)}`,
        `export STARTNOOW_LOCAL_ACCESS_TOKEN=${quoteShellValue(tokenValue)}`,
    ].join('\n')
    const directRuntimeMcpCommand = 'node --import tsx scripts/startnoow-runtime-mcp.ts'
    const directClaudeWorkerCommand = 'node --import tsx scripts/startnoow-runtime-claude.ts --worker --verbose'
    const directCodexWorkerCommand = 'node --import tsx scripts/startnoow-runtime-codex.ts --worker --verbose'
    const directCodexListCommand = 'node --import tsx scripts/startnoow-runtime-codex.ts --list'

    return {
        commonEnv,
        claudeCodeMcp: [
            commonEnv,
            `export STARTNOOW_RUNTIME_TOOL=${quoteShellValue('claude_code')}`,
            directRuntimeMcpCommand,
        ].join('\n'),
        claudeCodeWorker: [
            commonEnv,
            directClaudeWorkerCommand,
        ].join('\n'),
        codexMcpInstall: [
            commonEnv,
            repoRootEnv,
            [
                'codex mcp add startnoow-local',
                `--env STARTNOOW_BASE_URL=${quoteShellValue(input.baseUrl)}`,
                `--env STARTNOOW_WORKSPACE_ID=${quoteShellValue(input.workspaceId)}`,
                `--env STARTNOOW_LOCAL_ACCESS_TOKEN=${quoteShellValue(tokenValue)}`,
                `--env STARTNOOW_RUNTIME_TOOL=${quoteShellValue('codex')}`,
                '-- /bin/zsh -f -c "cd \\"$STARTNOOW_REPO_ROOT\\" && exec node --import tsx scripts/startnoow-runtime-mcp.ts"',
            ].join(' '),
        ].join('\n'),
        codexWorker: [
            commonEnv,
            directCodexWorkerCommand,
        ].join('\n'),
        codexOneShotList: [
            commonEnv,
            directCodexListCommand,
        ].join('\n'),
    }
}
