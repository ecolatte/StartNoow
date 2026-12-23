type JsonRecord = Record<string, unknown>

export interface ExecutionReadyTaskPacketBrief {
    packetVersion?: string | null
    packetSummary?: string | null
    problemStatement?: string | null
    technicalGoal?: string | null
    definitionOfDone?: string | null
    targetRepositoryName?: string | null
    targetScope?: string | null
    implementationSteps: string[]
    acceptanceCriteria: string[]
    recentClarifications: string[]
    askHumanBoundaries: string[]
    knownFailures: string[]
    knownOpenQuestions: string[]
    disallowedActions: string[]
    requiredArtifacts: string[]
    completionExpectation?: string | null
    resultSummaryFormat?: string | null
}

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

function readString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function readStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return []
    }

    return value
        .map(item => readString(item))
        .filter((item): item is string => Boolean(item))
}

function hasMeaningfulPacketContent(packet: ExecutionReadyTaskPacketBrief): boolean {
    return Boolean(
        packet.packetSummary
        || packet.problemStatement
        || packet.technicalGoal
        || packet.definitionOfDone
        || packet.targetScope
        || packet.implementationSteps.length > 0
        || packet.acceptanceCriteria.length > 0
        || packet.recentClarifications.length > 0
        || packet.askHumanBoundaries.length > 0
        || packet.knownFailures.length > 0
        || packet.knownOpenQuestions.length > 0
        || packet.disallowedActions.length > 0
        || packet.requiredArtifacts.length > 0
        || packet.completionExpectation
        || packet.resultSummaryFormat
    )
}

function formatList(label: string, items: string[], maxItems = items.length): string[] {
    if (items.length === 0) {
        return []
    }

    const visibleItems = items.slice(0, maxItems)
    return [
        `${label}:`,
        ...visibleItems.map((item, index) => `${index + 1}. ${item}`),
    ]
}

export function extractExecutionReadyTaskPacketBrief(
    contextPayload: Record<string, unknown> | null | undefined
): ExecutionReadyTaskPacketBrief | null {
    const packet = asRecord(contextPayload?.executionReadyTaskPacket)
    if (!packet) {
        return null
    }

    const targetPaths = readStringArray(packet.targetPaths)
    const targetModules = readStringArray(packet.targetModules)
    const targetRepositoryName = readString(packet.targetRepositoryName)
    const targetScope = targetPaths.length > 0
        ? targetPaths.join(' / ')
        : targetModules.length > 0
            ? targetModules.join(' / ')
            : targetRepositoryName

    const brief: ExecutionReadyTaskPacketBrief = {
        packetVersion: readString(packet.packetVersion),
        packetSummary: readString(packet.packetSummary),
        problemStatement: readString(packet.problemStatement),
        technicalGoal: readString(packet.technicalGoal),
        definitionOfDone: readString(packet.definitionOfDone),
        targetRepositoryName,
        targetScope,
        implementationSteps: readStringArray(packet.implementationSteps),
        acceptanceCriteria: readStringArray(packet.acceptanceCriteria),
        recentClarifications: readStringArray(packet.recentClarifications),
        askHumanBoundaries: readStringArray(packet.askHumanBoundaries),
        knownFailures: readStringArray(packet.knownFailures),
        knownOpenQuestions: readStringArray(packet.knownOpenQuestions),
        disallowedActions: readStringArray(packet.disallowedActions),
        requiredArtifacts: readStringArray(packet.requiredArtifacts),
        completionExpectation: readString(packet.completionExpectation),
        resultSummaryFormat: readString(packet.resultSummaryFormat),
    }

    return hasMeaningfulPacketContent(brief) ? brief : null
}

export function buildExecutionReadyTaskPacketPromptSection(
    packet: ExecutionReadyTaskPacketBrief
): string {
    const lines: string[] = []

    if (packet.packetSummary) {
        lines.push(`Summary: ${packet.packetSummary}`)
    }
    if (packet.technicalGoal) {
        lines.push(`Technical Goal: ${packet.technicalGoal}`)
    }
    if (packet.problemStatement) {
        lines.push(`Problem Statement: ${packet.problemStatement}`)
    }
    if (packet.definitionOfDone) {
        lines.push(`Definition of Done: ${packet.definitionOfDone}`)
    }
    if (packet.targetScope) {
        lines.push(`Target Scope: ${packet.targetScope}`)
    }
    if (packet.targetRepositoryName && packet.targetScope !== packet.targetRepositoryName) {
        lines.push(`Target Repository: ${packet.targetRepositoryName}`)
    }

    lines.push(...formatList('Implementation Steps', packet.implementationSteps, 6))
    lines.push(...formatList('Acceptance Criteria', packet.acceptanceCriteria, 6))
    lines.push(...formatList('Recent Clarifications', packet.recentClarifications, 4))
    lines.push(...formatList('Known Failures', packet.knownFailures, 4))
    lines.push(...formatList('Open Questions', packet.knownOpenQuestions, 4))
    lines.push(...formatList('Ask Human Boundaries', packet.askHumanBoundaries, 4))
    lines.push(...formatList('Disallowed Actions', packet.disallowedActions, 4))

    if (packet.requiredArtifacts.length > 0) {
        lines.push(`Required Artifacts: ${packet.requiredArtifacts.join(', ')}`)
    }
    if (packet.completionExpectation) {
        lines.push(`Completion Expectation: ${packet.completionExpectation}`)
    }
    if (packet.resultSummaryFormat) {
        lines.push(`Result Summary Format: ${packet.resultSummaryFormat}`)
    }

    return [
        'Execution Task Packet (Primary Input):',
        ...lines,
    ].join('\n')
}

export function resolveExecutionGoalFromTaskPacket(
    packet: ExecutionReadyTaskPacketBrief | null | undefined,
    fallbackGoal: string
): string {
    return packet?.technicalGoal
        ?? packet?.packetSummary
        ?? packet?.problemStatement
        ?? fallbackGoal
}

export function buildExecutionReadyTaskPacketUserInstruction(
    packet: ExecutionReadyTaskPacketBrief | null | undefined
): string | null {
    if (!packet) {
        return null
    }

    const lines: string[] = []

    if (packet.problemStatement) {
        lines.push(`Problem Statement: ${packet.problemStatement}`)
    }
    if (packet.definitionOfDone) {
        lines.push(`Definition of Done: ${packet.definitionOfDone}`)
    }
    if (packet.targetScope) {
        lines.push(`Target Scope: ${packet.targetScope}`)
    }

    lines.push(...formatList('Implementation Steps', packet.implementationSteps, 4))
    lines.push(...formatList('Acceptance Criteria', packet.acceptanceCriteria, 4))
    lines.push(...formatList('Recent Clarifications', packet.recentClarifications, 3))
    lines.push(...formatList('Ask Human Boundaries', packet.askHumanBoundaries, 3))

    if (packet.requiredArtifacts.length > 0) {
        lines.push(`Required Artifacts: ${packet.requiredArtifacts.join(', ')}`)
    }

    return lines.length > 0 ? lines.join('\n') : null
}
