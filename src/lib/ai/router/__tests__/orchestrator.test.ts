/**
 * AI Integration Test
 * AI 集成测试 - 验证 Router -> Planner -> Executor 的完整流程
 * 
 * 使用 Mock 对象，不依赖真实 LLM 调用
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { getAIOrchestrator } from '@/lib/ai/orchestrator'
import { ContextBundle } from '@/lib/ai/router/types'
import * as ExecutorModule from '@/lib/ai/executor'

// Mocks
vi.mock('@/lib/ai/router/intent-classifier', () => ({
    classifyIntent: vi.fn(),
    classifyIntentFast: vi.fn(),
    canExecuteDirectly: vi.fn().mockReturnValue(true),
}))

vi.mock('@/lib/ai/executor', async () => {
    return {
        getPlanExecutionService: vi.fn().mockReturnValue({
            execute: vi.fn().mockResolvedValue({
                success: true,
                plan: { id: 'plan-mock', steps: [] },
                executionResult: { success: true }
            }),
            setProgressCallback: vi.fn(),
            executeAction: vi.fn(),
        }),
        executeAction: vi.fn().mockResolvedValue({
            success: true,
            output: 'mock-action-result',
            steps: [],
            totalDuration: 100,
            retryCount: 0,
            reflections: []
        }),
        initializeToolRegistry: vi.fn().mockResolvedValue(undefined),
        createToolExecutor: vi.fn(),
        createCombinedExecutor: vi.fn(),
    }
})

vi.mock('@/lib/ai/planner/planner-agent', () => {
    return {
        getPlannerAgent: vi.fn().mockReturnValue({
            createPlan: vi.fn(),
            replan: vi.fn(),
        }),
        PlannerAgent: vi.fn(),
    }
})

vi.mock('@/lib/ai/skills/loader', async () => {
    return {
        getSkillById: vi.fn(() => null),
        getSkillPrompt: vi.fn(() => 'prompt'),
        loadAllSkills: vi.fn(() => []),
    }
})

// Mock Context
const mockContext: ContextBundle = {
    user: { id: 'user-1', name: 'Test User' },
    workspace: { id: 'ws-1', name: 'Test Workspace' },
    page: { path: '/tasks', type: 'dashboard', params: {} },
    mentions: [],
    temporal: {
        now: new Date(),
        timezone: 'Asia/Shanghai',
        isWorkingHours: true,
    }
}

describe('AI Orchestrator Integration', () => {
    let orchestrator: ReturnType<typeof getAIOrchestrator>

    beforeEach(() => {
        vi.clearAllMocks()
        orchestrator = getAIOrchestrator()
    })

    describe('Atomic Action Flow', () => {
        it('should execute tool directly for atomic actions', async () => {
            // Mock Intent Classifier
            const intentClassifier = await import('@/lib/ai/router/intent-classifier')
            vi.mocked(intentClassifier.classifyIntentFast).mockReturnValue({
                l1: 'atomic_action',
                l2: 'create_task',
                confidence: 0.95,
                suggestedTools: ['createTask'],
                reasoning: 'Direct match'
            })

            // Execute
            const result = await orchestrator.process({
                message: 'Create a task',
                context: mockContext,
                config: { enableFastClassification: true }
            })

            // Verify
            expect(result.success).toBe(true)
            expect(result.type).toBe('tool_result')
            expect(result.classification.l1).toBe('atomic_action')
            // executeAction is mocked above
            expect(ExecutorModule.executeAction).toHaveBeenCalledWith('createTask', {}, mockContext)
        })
    })

    describe('Skill Execution Flow', () => {
        it('should route project planning classifications to project-manager consultation', async () => {
            // Mock Intent Classifier
            const intentClassifier = await import('@/lib/ai/router/intent-classifier')
            vi.mocked(intentClassifier.classifyIntentFast).mockReturnValue(null)
            vi.mocked(intentClassifier.classifyIntent).mockResolvedValue({
                l1: 'skill_execution',
                l2: 'project_planning',
                confidence: 0.9,
                suggestedSkill: 'project-manager',
                reasoning: 'Complex task'
            })

            // Mock Plan Execution Service is already handled by global mock
            const service = ExecutorModule.getPlanExecutionService()

            // Execute
            const result = await orchestrator.process({
                message: 'Plan a new project',
                context: mockContext,
                config: { enablePlanning: true }
            })

            // Verify
            expect(result.success).toBe(true)
            expect(result.type).toBe('expert_context')
            expect(result.classification.l2).toBe('project_management')
            expect(result.expertContext?.skillId).toBe('project-manager')
            expect(service.execute).not.toHaveBeenCalled()
        })
    })

    describe('Expert Consultation Flow', () => {
        it('should return context for expert consultation', async () => {
            // Mock Intent Classifier
            const intentClassifier = await import('@/lib/ai/router/intent-classifier')
            vi.mocked(intentClassifier.classifyIntentFast).mockReturnValue(null)
            vi.mocked(intentClassifier.classifyIntent).mockResolvedValue({
                l1: 'expert_consultation',
                l2: 'project_management',
                confidence: 0.85,
                suggestedRole: 'expert-pm',
                reasoning: 'Consultation'
            })

            // Execute
            const result = await orchestrator.process({
                message: 'How should I manage this?',
                context: mockContext
            })

            // Verify
            expect(result.success).toBe(true)
            expect(result.type).toBe('expert_context')
            expect(result.expertContext).toBeDefined()
            expect(result.expertContext?.skillId).toBe('project-manager')
        })
    })
})
