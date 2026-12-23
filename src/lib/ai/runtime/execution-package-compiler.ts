import { createHash } from 'crypto'
import { buildExecutionReadyTaskPacketPromptSection } from './execution-ready-task-packet-brief'
import type { ExecutionPackageIR, ExecutionPackageTargetDriver } from './execution-package-ir'

export type HostExecutionPackageContentType = 'text' | 'json' | 'yaml' | 'markdown'

export interface HostExecutionPackageFile {
    relativePath: string
    content: string
    contentType: HostExecutionPackageContentType
}

export interface HostExecutionPackage {
    packageVersion: string
    driver: ExecutionPackageTargetDriver
    packageKind: string
    files: HostExecutionPackageFile[]
    env: Record<string, string>
    cliArgs: string[]
    metadata: Record<string, unknown>
}

export interface ExecutionPackageCompiler {
    readonly driver: ExecutionPackageTargetDriver
    compile(ir: ExecutionPackageIR): Promise<HostExecutionPackage>
}

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function stableNormalize(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(item => stableNormalize(item))
    }

    if (value && typeof value === 'object') {
        return Object.keys(value as JsonRecord)
            .sort()
            .reduce<JsonRecord>((accumulator, key) => {
                accumulator[key] = stableNormalize((value as JsonRecord)[key])
                return accumulator
            }, {})
    }

    return value
}

function stableJson(value: unknown): string {
    return JSON.stringify(stableNormalize(value), null, 2)
}

function buildInstructionSections(ir: ExecutionPackageIR): string[] {
    const sections: string[] = []
    const taskPacketBrief = ir.context.taskPacketBrief ?? null

    if (taskPacketBrief) {
        sections.push(buildExecutionReadyTaskPacketPromptSection(taskPacketBrief))
    }

    sections.push(
        `Goal:\n${ir.execution.goal}`,
        `Execution Intent:\n${ir.execution.executionIntent}`,
        `Interaction Mode:\n${ir.execution.interactionMode}`,
    )

    if (ir.execution.userInstruction) {
        sections.push(`User Instruction:\n${ir.execution.userInstruction}`)
    }

    if (ir.context.summary) {
        sections.push(`Context Summary:\n${ir.context.summary}`)
    }

    const structuredBlocks: Array<[string, unknown]> = [
        ['Context Payload', ir.context.payload],
        ['Instruction Rules', ir.rules.instructions],
        ['Project Rules', ir.rules.projectRules],
        ['Runtime Hooks', ir.rules.hooks],
        ['Skills', ir.rules.skills],
        ['Subagents', ir.rules.subagents],
        ['Governance', ir.governance],
        ['Delivery Policies', ir.delivery],
        ['Session', ir.session],
        ['Transport', ir.transport],
    ]

    for (const [label, value] of structuredBlocks) {
        if (value !== undefined && value !== null) {
            sections.push(`${label}:\n${stableJson(value)}`)
        }
    }

    sections.push(
        [
            'Execution Requirements:',
            '- Treat the execution task packet as the primary plan when present.',
            '- Stay inside the declared governance and delivery policies.',
            '- Keep output concise and suitable for StartNoow run-summary ingestion.',
        ].join('\n')
    )

    return sections
}

function buildEntryInstructionDocument(ir: ExecutionPackageIR): string {
    return buildInstructionSections(ir).join('\n\n')
}

function buildCommonEnv(ir: ExecutionPackageIR): Record<string, string> {
    return {
        STARTNOOW_WORKSPACE_ID: ir.identity.workspaceId,
        STARTNOOW_TASK_ID: ir.identity.taskId,
        STARTNOOW_EXECUTION_THREAD_ID: ir.identity.executionThreadId,
        STARTNOOW_RUN_ID: ir.identity.runId,
        STARTNOOW_ATTEMPT_ID: ir.identity.attemptId,
        STARTNOOW_ATTEMPT_NO: String(ir.identity.attemptNo),
        STARTNOOW_EMPLOYEE_ID: ir.identity.employeeId,
        STARTNOOW_TARGET_DRIVER: ir.targetDriver,
        STARTNOOW_EXECUTION_INTENT: ir.execution.executionIntent,
        STARTNOOW_INTERACTION_MODE: ir.execution.interactionMode,
        ...(ir.governance.permissionPreset
            ? { STARTNOOW_PERMISSION_PRESET: ir.governance.permissionPreset }
            : {}),
    }
}

function buildPackageHash(pkg: Omit<HostExecutionPackage, 'metadata'>, metadata: Record<string, unknown>): string {
    return createHash('sha256')
        .update(stableJson({
            ...pkg,
            metadata,
        }))
        .digest('hex')
}

function buildExecutionPackageRecord(
    ir: ExecutionPackageIR,
    driver: ExecutionPackageTargetDriver,
    packageKind: string,
    files: HostExecutionPackageFile[],
    metadata: Record<string, unknown>,
    cliArgs: string[] = []
): HostExecutionPackage {
    const basePackage = {
        packageVersion: ir.irVersion,
        driver,
        packageKind,
        files,
        env: buildCommonEnv(ir),
        cliArgs,
    }
    const packageHash = buildPackageHash(basePackage, metadata)

    return {
        ...basePackage,
        metadata: {
            ...metadata,
            packageHash,
            sourceIrVersion: ir.irVersion,
        },
    }
}

function buildRuntimePackageMetadata(
    ir: ExecutionPackageIR,
    entryFile: string,
    settingsFile: string,
    format: 'claude' | 'codex'
): Record<string, unknown> {
    return {
        format,
        entryFile,
        settingsFile,
        identity: ir.identity,
        session: ir.session,
        transport: ir.transport,
    }
}

export class ClaudeExecutionPackageCompiler implements ExecutionPackageCompiler {
    readonly driver = 'CLAUDE_CODE' as const

    async compile(ir: ExecutionPackageIR): Promise<HostExecutionPackage> {
        const entryFile = 'CLAUDE.md'
        const settingsFile = '.claude/settings.json'
        const files: HostExecutionPackageFile[] = [
            {
                relativePath: entryFile,
                content: buildEntryInstructionDocument(ir),
                contentType: 'markdown',
            },
            {
                relativePath: settingsFile,
                content: stableJson({
                    permissionPreset: ir.governance.permissionPreset,
                    interactionMode: ir.execution.interactionMode,
                    session: ir.session,
                    transport: ir.transport,
                    delivery: ir.delivery,
                }),
                contentType: 'json',
            },
            {
                relativePath: '.startnoow/execution-package.json',
                content: stableJson(buildRuntimePackageMetadata(ir, entryFile, settingsFile, 'claude')),
                contentType: 'json',
            },
        ]

        return buildExecutionPackageRecord(
            ir,
            this.driver,
            'claude_code_session_package',
            files,
            buildRuntimePackageMetadata(ir, entryFile, settingsFile, 'claude')
        )
    }
}

export class CodexExecutionPackageCompiler implements ExecutionPackageCompiler {
    readonly driver = 'CODEX' as const

    async compile(ir: ExecutionPackageIR): Promise<HostExecutionPackage> {
        const entryFile = 'STARTNOOW_EXECUTION.md'
        const settingsFile = '.codex/config.json'
        const files: HostExecutionPackageFile[] = [
            {
                relativePath: entryFile,
                content: buildEntryInstructionDocument(ir),
                contentType: 'markdown',
            },
            {
                relativePath: settingsFile,
                content: stableJson({
                    sandbox: 'workspace-write',
                    interactionMode: ir.execution.interactionMode,
                    governance: ir.governance,
                    session: ir.session,
                    transport: ir.transport,
                }),
                contentType: 'json',
            },
            {
                relativePath: '.startnoow/execution-package.json',
                content: stableJson(buildRuntimePackageMetadata(ir, entryFile, settingsFile, 'codex')),
                contentType: 'json',
            },
        ]

        return buildExecutionPackageRecord(
            ir,
            this.driver,
            'codex_session_package',
            files,
            buildRuntimePackageMetadata(ir, entryFile, settingsFile, 'codex')
        )
    }
}

export function createDefaultExecutionPackageCompiler(
    driver: ExecutionPackageTargetDriver
): ExecutionPackageCompiler {
    switch (driver) {
        case 'CLAUDE_CODE':
            return new ClaudeExecutionPackageCompiler()
        case 'CODEX':
            return new CodexExecutionPackageCompiler()
        default:
            throw new Error(`No default execution package compiler is registered for driver ${driver}`)
    }
}
