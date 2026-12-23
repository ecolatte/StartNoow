/**
 * Tool Dispatcher Tests
 * 工具分发器测试
 *
 * 测试覆盖:
 * 1. HITL 检查 (checkHITLRequired)
 * 2. 执行计划分发 (dispatch)
 * 3. 角色和技能配置获取
 * 4. 高风险操作检测
 */

import { describe, it, expect } from 'vitest'
import {
  dispatch,
  checkHITLRequired,
  getRoleConfig,
  getSkillConfig,
} from '../tool-dispatcher'
import { CONFIDENCE_THRESHOLDS } from '../types'
import {
  createMockContextBundle,
  createMockClassificationResult,
} from './test-utils'

describe('Tool Dispatcher', () => {
  describe('checkHITLRequired', () => {
    describe('Low Confidence', () => {
      it('should require HITL for very low confidence', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'create_task',
          0.3
        )
        const context = createMockContextBundle()

        const result = await checkHITLRequired(classification, context)

        expect(result.required).toBe(true)
        expect(result.reason).toBe('low_confidence')
        expect(result.askHumanParams).toBeDefined()
        expect(result.askHumanParams?.type).toBe('choice')
      })

      it('should require HITL for below LOW threshold', async () => {
        const classification = createMockClassificationResult(
          'skill_execution',
          'project_planning',
          CONFIDENCE_THRESHOLDS.LOW - 0.01
        )
        const context = createMockContextBundle()

        const result = await checkHITLRequired(classification, context)

        expect(result.required).toBe(true)
        expect(result.reason).toBe('low_confidence')
      })

      it('should not require HITL for exactly LOW threshold', async () => {
        const classification = createMockClassificationResult(
          'casual_chat',
          'greeting',
          CONFIDENCE_THRESHOLDS.LOW
        )
        const context = createMockContextBundle()

        const result = await checkHITLRequired(classification, context)

        expect(result.required).toBe(false)
      })
    })

    describe('High Risk Actions', () => {
      it('should require HITL for delete operations', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'delete_entity',
          0.95
        )
        const context = createMockContextBundle()

        const result = await checkHITLRequired(classification, context)

        expect(result.required).toBe(true)
        expect(result.reason).toBe('high_risk')
        expect(result.askHumanParams?.type).toBe('confirmation')
        expect(result.askHumanParams?.riskLevel).toBe('high')
      })

      it('should include context for high risk operations', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'delete_entity',
          0.95
        )
        const context = createMockContextBundle({
          page: {
            path: '/tasks/task-123',
            type: 'task_detail',
            params: {},
            activeEntity: {
              type: 'task',
              id: 'task-123',
              data: { title: 'Test Task' },
            },
          },
        })

        const result = await checkHITLRequired(classification, context)

        expect(result.askHumanParams?.context).toContain('task')
        expect(result.askHumanParams?.context).toContain('Test Task')
      })
    })

    describe('Missing Parameters', () => {
      it('should require HITL when delete target is unclear', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'delete_entity',
          0.95
        )
        const context = createMockContextBundle({
          page: {
            path: '/dashboard',
            type: 'dashboard',
            params: {},
            // No activeEntity
          },
          mentions: [], // No mentions
        })

        const result = await checkHITLRequired(classification, context)

        expect(result.required).toBe(true)
        // Should trigger high_risk first, then missing_params
        expect(['high_risk', 'missing_params']).toContain(result.reason)
      })
    })

    describe('No HITL Required', () => {
      it('should not require HITL for safe high-confidence operations', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'create_task',
          0.95
        )
        const context = createMockContextBundle()

        const result = await checkHITLRequired(classification, context)

        expect(result.required).toBe(false)
        expect(result.reason).toBeUndefined()
        expect(result.askHumanParams).toBeUndefined()
      })

      it('should not require HITL for casual chat', async () => {
        const classification = createMockClassificationResult(
          'casual_chat',
          'greeting',
          0.98
        )
        const context = createMockContextBundle()

        const result = await checkHITLRequired(classification, context)

        expect(result.required).toBe(false)
      })

      it('should not require HITL for skill execution with good confidence', async () => {
        const classification = createMockClassificationResult(
          'skill_execution',
          'project_planning',
          0.88
        )
        const context = createMockContextBundle()

        const result = await checkHITLRequired(classification, context)

        expect(result.required).toBe(false)
      })
    })
  })

  describe('dispatch', () => {
    describe('Atomic Actions', () => {
      it('should create atomic execution plan for create_task', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'create_task',
          0.95
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps).toBeDefined()
        expect(plan.atomicSteps?.length).toBeGreaterThan(0)
        expect(plan.atomicSteps?.[0].tool).toBe('createTask')
      })

      it('should create atomic plan for navigation', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'navigate',
          0.92
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.some(s => s.tool === 'navigateTo')).toBe(true)
      })

      it('should create atomic plan for undo_action', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'undo_action',
          0.95
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.some(s => s.tool === 'undoLastOperation')).toBe(true)
      })

      it('should use listUndoableOperations when undo_action asks for history', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'undo_action',
          0.95
        )
        const context = createMockContextBundle({
          rawMessage: '给我看可撤销操作列表',
        })

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.[0]?.tool).toBe('listUndoableOperations')
      })

      it('should use previewUndoOperation when operationId is present but not explicitly confirmed', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'undo_action',
          0.95
        )
        const context = createMockContextBundle({
          rawMessage: '撤销操作 operationId:op_1234567890',
        })

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.[0]?.tool).toBe('previewUndoOperation')
        expect(plan.atomicSteps?.[0]?.params).toEqual(
          expect.objectContaining({ operationId: 'op_1234567890' })
        )
      })

      it('should pass includeCrossSession when listing undo history across sessions', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'undo_action',
          0.95
        )
        const context = createMockContextBundle({
          rawMessage: '查看全部可撤销历史（跨会话）',
        })

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.[0]?.tool).toBe('listUndoableOperations')
        expect(plan.atomicSteps?.[0]?.params).toEqual(
          expect.objectContaining({ includeCrossSession: true })
        )
      })

      it('should use previewUndoOperation and pass rank when user asks to undo the nth item', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'undo_action',
          0.95
        )
        const context = createMockContextBundle({
          rawMessage: '撤销第2条',
        })

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.[0]?.tool).toBe('previewUndoOperation')
        expect(plan.atomicSteps?.[0]?.params).toEqual(
          expect.objectContaining({ rank: 2 })
        )
      })

      it('should execute undoLastOperation when user explicitly confirms', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'undo_action',
          0.95
        )
        const context = createMockContextBundle({
          rawMessage: '确认撤销 operationId:op_1234567890',
        })

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.[0]?.tool).toBe('undoLastOperation')
        expect(plan.atomicSteps?.[0]?.params).toEqual(
          expect.objectContaining({ operationId: 'op_1234567890' })
        )
      })

      it('should use router model for atomic actions', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'create_project',
          0.95
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.modelConfig.role).toBe('router')
        expect(plan.modelConfig.temperature).toBeLessThanOrEqual(0.5)
      })

      it('should include manageProjectPhases in update_entity tool mapping', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'update_entity',
          0.95
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps).toBeDefined()

        // 验证工具列表包含 manageProjectPhases
        const toolNames = plan.atomicSteps?.map(step => step.tool) || []
        expect(toolNames).toContain('manageProjectPhases')
        expect(toolNames).toContain('updateTask')
        expect(toolNames).toContain('updateProject')
      })
    })

    describe('Skill Execution', () => {
      it('should route legacy project_planning to project-manager', async () => {
        const classification = createMockClassificationResult(
          'skill_execution',
          'project_planning',
          0.88
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('sub_agent')
        expect(plan.subAgent).toBeDefined()
        expect(plan.subAgent?.roleId).toBe('project-manager')
        expect(plan.subAgent?.tools).toContain('openBlueprint')
        expect(plan.subAgent?.tools).toContain('generateProjectPlan')
        expect(plan.subAgent?.tools).toContain('updateBlueprintStructure')
        expect(plan.subAgent?.tools).toContain('updateBlueprintTask')
        expect(plan.subAgent?.tools).toContain('updateTaskSchedule')
        expect(plan.subAgent?.tools).toContain('previewTaskScheduleShift')
      })

      it('should create skill plan for document_writing', async () => {
        const classification = createMockClassificationResult(
          'skill_execution',
          'document_writing',
          0.85
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

      expect(plan.type).toBe('skill')
      expect(plan.skill?.id).toBe('doc-assistant')
    })

      it('should expose planning workspace tools for document_to_project', async () => {
        const classification = createMockClassificationResult(
          'skill_execution',
          'document_to_project',
          0.85
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('skill')
        expect(plan.skill?.id).toBe('doc-parser')
        expect(plan.skill?.tools).toContain('openBlueprint')
        expect(plan.skill?.tools).toContain('generateProjectPlan')
        expect(plan.skill?.tools).toContain('updateBlueprintStructure')
        expect(plan.skill?.tools).toContain('updateBlueprintTask')
        expect(plan.skill?.tools).toContain('updateTaskSchedule')
      })

      it('should use reasoning model for skills', async () => {
        const classification = createMockClassificationResult(
          'skill_execution',
          'deep_research',
          0.88
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.modelConfig.role).toBe('reasoning')
        expect(plan.contextInjection.includeRAG).toBe(true)
      })
    })

    describe('Expert Consultation', () => {
      it('should create sub_agent plan for project_management', async () => {
        const classification = createMockClassificationResult(
          'expert_consultation',
          'project_management',
          0.85
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('sub_agent')
        expect(plan.subAgent).toBeDefined()
        expect(plan.subAgent?.roleId).toBe('project-manager')
        expect(plan.subAgent?.tools).toContain('createProject')
      })

      it('should create sub_agent plan for operations_strategy', async () => {
        const classification = createMockClassificationResult(
          'expert_consultation',
          'operations_strategy',
          0.85
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('sub_agent')
        expect(plan.subAgent?.roleId).toBe('operations-specialist')
      })

      it('should include initial prompt for sub-agents', async () => {
        const classification = createMockClassificationResult(
          'expert_consultation',
          'legal_advisory',
          0.85
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.subAgent?.initialPrompt).toBeDefined()
        expect(plan.subAgent?.initialPrompt.length).toBeGreaterThan(0)
      })
    })

    describe('Knowledge Query', () => {
      it('should create hybrid plan for knowledge queries', async () => {
        const classification = createMockClassificationResult(
          'knowledge_query',
          'document_search',
          0.80
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('hybrid')
        expect(plan.atomicSteps).toBeDefined()
        expect(plan.atomicSteps?.some(s => s.tool === 'searchKnowledgeBase')).toBe(true)
      })

      it('should enable RAG for knowledge queries', async () => {
        const classification = createMockClassificationResult(
          'knowledge_query',
          'project_search',
          0.75
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.contextInjection.includeRAG).toBe(true)
        expect(plan.contextInjection.ragTopK).toBe(10)
      })
    })

    describe('Casual Chat', () => {
      it('should create chat plan for greetings', async () => {
        const classification = createMockClassificationResult(
          'casual_chat',
          'greeting',
          0.98
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('chat')
        expect(plan.atomicSteps).toBeUndefined()
        expect(plan.skill).toBeUndefined()
        expect(plan.subAgent).toBeUndefined()
      })

      it('should use higher temperature for chat', async () => {
        const classification = createMockClassificationResult(
          'casual_chat',
          'general',
          0.9
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.modelConfig.temperature).toBeGreaterThanOrEqual(0.7)
      })
    })

    describe('HITL Integration', () => {
      it('should create HITL plan for low confidence', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'create_task',
          0.3
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('hitl')
        expect(plan.hitlStep).toBeDefined()
        expect(plan.hitlStep?.reason).toBe('low_confidence')
        expect(plan.hitlStep?.askHuman).toBeDefined()
        expect(plan.hitlStep?.onConfirm).toBeDefined()
        expect(plan.hitlStep?.onCancel).toBeDefined()
      })

      it('should fallback to atomic plan when delete target is unclear', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'delete_entity',
          0.95
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.some((step) => step.tool === 'deleteTask')).toBe(true)
      })

      it('should include delete tool in fallback atomic plan', async () => {
        const classification = createMockClassificationResult(
          'atomic_action',
          'delete_entity',
          0.95
        )
        const context = createMockContextBundle()

        const plan = await dispatch(classification, context)

        expect(plan.type).toBe('atomic')
        expect(plan.atomicSteps?.length).toBeGreaterThan(0)
        expect(plan.atomicSteps?.[0].tool).toBe('deleteTask')
      })
    })
  })

  describe('getRoleConfig', () => {
    it('should return project-manager config', () => {
      const config = getRoleConfig('project_management')

      expect(config).toBeDefined()
      expect(config?.roleId).toBe('project-manager')
      expect(config?.displayName).toContain('陆行舟')
      expect(config?.tools).toContain('createProject')
      expect(config?.tools).toContain('openBlueprint')
      expect(config?.tools).toContain('generateProjectPlan')
      expect(config?.tools).toContain('updateProjectBlueprint')
      expect(config?.tools).toContain('updateBlueprintStructure')
      expect(config?.tools).toContain('updateBlueprintTask')
      expect(config?.tools).toContain('updateTaskSchedule')
      expect(config?.tools).toContain('previewTaskScheduleShift')
      expect(config?.tools).toContain('applyTaskScheduleShift')
      expect(config?.tools).toContain('closeBlueprint')
      expect(config?.tools).toContain('previewAiEngineeringTaskProposal')
      expect(config?.tools).not.toContain('confirmAiEngineeringTaskProposal')
    })

    it('should return operations-specialist config', () => {
      const config = getRoleConfig('operations_strategy')

      expect(config).toBeDefined()
      expect(config?.roleId).toBe('operations-specialist')
      expect(config?.tools).toContain('queryProjects')
    })

    it('should return legal-advisor config', () => {
      const config = getRoleConfig('legal_advisory')

      expect(config).toBeDefined()
      expect(config?.roleId).toBe('legal-advisor')
    })

    it('should return undefined for unknown role', () => {
      const config = getRoleConfig('unknown_role')
      expect(config).toBeUndefined()
    })
  })

  describe('getSkillConfig', () => {
    it('should return undefined for legacy project_planning', () => {
      const config = getSkillConfig('project_planning')

      expect(config).toBeUndefined()
    })

    it('should return doc-assistant skill config', () => {
      const config = getSkillConfig('document_writing')

      expect(config).toBeDefined()
      expect(config?.skillId).toBe('doc-assistant')
    })

    it('should return canonical cycle-planner skill config', () => {
      const config = getSkillConfig('cycle_planning')

      expect(config).toBeDefined()
      expect(config?.skillId).toBe('cycle-planner')
    })

    it('should return undefined for unknown skill', () => {
      const config = getSkillConfig('unknown_skill')
      expect(config).toBeUndefined()
    })
  })

  describe('Execution Plan Structure', () => {
    it('should always include modelConfig', async () => {
      const testCases = [
        createMockClassificationResult('atomic_action', 'create_task', 0.95),
        createMockClassificationResult('skill_execution', 'project_planning', 0.88),
        createMockClassificationResult('casual_chat', 'greeting', 0.98),
      ]

      for (const classification of testCases) {
        const plan = await dispatch(classification, createMockContextBundle())
        expect(plan.modelConfig).toBeDefined()
        expect(plan.modelConfig.provider).toBeDefined()
        expect(plan.modelConfig.role).toBeDefined()
        expect(plan.modelConfig.temperature).toBeDefined()
      }
    })

    it('should always include contextInjection', async () => {
      const classification = createMockClassificationResult(
        'skill_execution',
        'deep_research',
        0.88
      )
      const plan = await dispatch(classification, createMockContextBundle())

      expect(plan.contextInjection).toBeDefined()
    })
  })
})
