import { describe, expect, it } from 'vitest'
import {
    buildExecutionReadyTaskPacketPromptSection,
    buildExecutionReadyTaskPacketUserInstruction,
    extractExecutionReadyTaskPacketBrief,
    resolveExecutionGoalFromTaskPacket,
} from '../execution-ready-task-packet-brief'

describe('execution-ready-task-packet-brief', () => {
    it('extracts the execution packet brief from runtime context payload', () => {
        const brief = extractExecutionReadyTaskPacketBrief({
            executionReadyTaskPacket: {
                packetVersion: '1.0',
                packetSummary: 'Fix packet-first execution flow',
                technicalGoal: 'Promote execution packet into primary runtime input',
                problemStatement: 'The packet is currently present only as nested JSON context.',
                definitionOfDone: 'The executor receives a dedicated packet section and packet-derived run input.',
                targetRepositoryName: 'StartNoow',
                targetPaths: ['src/lib/ai/runtime', 'src/lib/ai/mcp'],
                implementationSteps: ['Extract packet brief', 'Render prompt section'],
                acceptanceCriteria: ['Prompt contains dedicated packet section'],
                askHumanBoundaries: ['Ask when repository scope is unclear'],
                requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
                completionExpectation: 'Report completed work and remaining risks',
                resultSummaryFormat: 'SHORT_STATUS_AND_NEXT_STEP',
            },
        })

        expect(brief).toEqual({
            packetVersion: '1.0',
            packetSummary: 'Fix packet-first execution flow',
            technicalGoal: 'Promote execution packet into primary runtime input',
            problemStatement: 'The packet is currently present only as nested JSON context.',
            definitionOfDone: 'The executor receives a dedicated packet section and packet-derived run input.',
            targetRepositoryName: 'StartNoow',
            targetScope: 'src/lib/ai/runtime / src/lib/ai/mcp',
            implementationSteps: ['Extract packet brief', 'Render prompt section'],
            acceptanceCriteria: ['Prompt contains dedicated packet section'],
            recentClarifications: [],
            askHumanBoundaries: ['Ask when repository scope is unclear'],
            knownFailures: [],
            knownOpenQuestions: [],
            disallowedActions: [],
            requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
            completionExpectation: 'Report completed work and remaining risks',
            resultSummaryFormat: 'SHORT_STATUS_AND_NEXT_STEP',
        })
    })

    it('renders prompt and run-input text from the extracted brief', () => {
        const brief = extractExecutionReadyTaskPacketBrief({
            executionReadyTaskPacket: {
                packetSummary: 'Fix packet-first execution flow',
                technicalGoal: 'Promote execution packet into primary runtime input',
                problemStatement: 'The packet is currently present only as nested JSON context.',
                definitionOfDone: 'The executor receives a dedicated packet section.',
                targetModules: ['runtime', 'mcp'],
                implementationSteps: ['Extract packet brief', 'Render prompt section'],
                acceptanceCriteria: ['Prompt contains dedicated packet section'],
                recentClarifications: ['Use the startnoow-web repository and keep the scope on login only.'],
                askHumanBoundaries: ['Ask when repository scope is unclear'],
                requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
            },
        })

        expect(resolveExecutionGoalFromTaskPacket(brief, 'Fallback task title')).toBe(
            'Promote execution packet into primary runtime input'
        )

        expect(buildExecutionReadyTaskPacketUserInstruction(brief)).toContain(
            'Definition of Done: The executor receives a dedicated packet section.'
        )
        expect(buildExecutionReadyTaskPacketUserInstruction(brief)).toContain(
            'Recent Clarifications:'
        )

        const promptSection = buildExecutionReadyTaskPacketPromptSection(brief!)
        expect(promptSection).toContain('Execution Task Packet (Primary Input):')
        expect(promptSection).toContain('Technical Goal: Promote execution packet into primary runtime input')
        expect(promptSection).toContain('Use the startnoow-web repository and keep the scope on login only.')
        expect(promptSection).toContain('Required Artifacts: PATCH_ARTIFACT, RUN_SUMMARY')
    })
})
