/**
 * Intent Classifier Tests
 * 意图分类器测试
 *
 * 测试覆盖:
 * 1. 规则匹配 (Rule Matching) - 高置信度场景
 * 2. 快速分类 (classifyIntentFast)
 * 3. 置信度辅助函数 (needsConfirmation, canExecuteDirectly)
 * 4. 边界情况处理
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  classifyIntentFast,
  needsConfirmation,
  canExecuteDirectly,
} from '../intent-classifier'
import { CONFIDENCE_THRESHOLDS } from '../types'
import {
  createMockContextBundle,
  RULE_MATCHING_TEST_CASES,
  NO_RULE_MATCH_CASES,
} from './test-utils'

describe('Intent Classifier', () => {
  describe('classifyIntentFast - Rule Matching', () => {
    describe('Atomic Actions', () => {
      describe('create_task', () => {
        it.each(RULE_MATCHING_TEST_CASES.createTask)(
          'should match "%s" as create_task',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('atomic_action')
            expect(result?.l2).toBe('create_task')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.90)
          }
        )
      })

      describe('create_project', () => {
        it.each(RULE_MATCHING_TEST_CASES.createProject)(
          'should match "%s" as create_project',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('atomic_action')
            expect(result?.l2).toBe('create_project')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.90)
          }
        )
      })

      /* create_document moved to skill_execution
      describe('create_document', () => {
        it.each(RULE_MATCHING_TEST_CASES.createDocument)(
          'should match "%s" as create_document',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('atomic_action')
            expect(result?.l2).toBe('create_document')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.90)
          }
        )
      })
      */

      describe('navigate', () => {
        it.each(RULE_MATCHING_TEST_CASES.navigate)(
          'should match "%s" as navigate',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('atomic_action')
            expect(result?.l2).toBe('navigate')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.90)
          }
        )
      })

      describe('delete_entity', () => {
        it.each(RULE_MATCHING_TEST_CASES.deleteEntity)(
          'should match "%s" as delete_entity',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('atomic_action')
            expect(result?.l2).toBe('delete_entity')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.90)
          }
        )
      })

      describe('undo_action', () => {
        it.each(RULE_MATCHING_TEST_CASES.undoAction)(
          'should match "%s" as undo_action',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('atomic_action')
            expect(result?.l2).toBe('undo_action')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.90)
          }
        )
      })

      describe('update_entity - milestone creation', () => {
        it.each(RULE_MATCHING_TEST_CASES.updateEntityMilestone)(
          'should match "%s" as update_entity (not create_task)',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('atomic_action')
            expect(result?.l2).toBe('update_entity')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.90)
          }
        )
      })
    })

    describe('Skill Execution', () => {
      describe('project_management planning routes', () => {
        it.each(RULE_MATCHING_TEST_CASES.projectPlanning)(
          'should match "%s" as project_management',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('expert_consultation')
            expect(result?.l2).toBe('project_management')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.80)
          }
        )
      })

      describe('document_writing (including creation)', () => {
        const cases = [
          ...RULE_MATCHING_TEST_CASES.documentWriting,
          ...RULE_MATCHING_TEST_CASES.createDocument
        ]

        it.each(cases)(
          'should match "%s" as document_writing',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('skill_execution')
            expect(result?.l2).toBe('document_writing')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.80)
          }
        )
      })

      describe('help', () => {
        it.each(RULE_MATCHING_TEST_CASES.help)(
          'should match "%s" as help',
          (message) => {
            const result = classifyIntentFast(message)
            expect(result).not.toBeNull()
            expect(result?.l1).toBe('casual_chat')
            expect(result?.l2).toBe('help')
            expect(result?.confidence).toBeGreaterThanOrEqual(0.90)
          }
        )
      })
    })

    describe('No Match Cases', () => {
      it.each(NO_RULE_MATCH_CASES)(
        'should not match "%s" to any high-confidence rule',
        (message) => {
          const result = classifyIntentFast(message)
          // 应该返回 null 或者置信度低于阈值
          if (result) {
            expect(result.confidence).toBeLessThan(0.90)
          } else {
            expect(result).toBeNull()
          }
        }
      )
    })

    describe('Edge Cases', () => {
      it('should handle empty message', () => {
        const result = classifyIntentFast('')
        expect(result).toBeNull()
      })

      it('should handle whitespace-only message', () => {
        const result = classifyIntentFast('   ')
        expect(result).toBeNull()
      })

      it('should be case-insensitive for greetings', () => {
        const result1 = classifyIntentFast('HELLO')
        const result2 = classifyIntentFast('Hello')
        const result3 = classifyIntentFast('hello')

        expect(result1?.l2).toBe('greeting')
        expect(result2?.l2).toBe('greeting')
        expect(result3?.l2).toBe('greeting')
      })

      it('should handle message with extra whitespace', () => {
        const result = classifyIntentFast('  创建任务  ')
        expect(result).not.toBeNull()
        expect(result?.l2).toBe('create_task')
      })
    })
  })

  describe('Confidence Threshold Functions', () => {
    describe('needsConfirmation', () => {
      it('should return true for low confidence results', () => {
        const result = {
          l1: 'atomic_action' as const,
          l2: 'create_task' as const,
          confidence: 0.3,
        }
        expect(needsConfirmation(result)).toBe(true)
      })

      it('should return true for below-medium confidence', () => {
        const result = {
          l1: 'atomic_action' as const,
          l2: 'create_task' as const,
          confidence: 0.55,
        }
        expect(needsConfirmation(result)).toBe(true)
      })

      it('should return false for medium confidence', () => {
        const result = {
          l1: 'atomic_action' as const,
          l2: 'create_task' as const,
          confidence: CONFIDENCE_THRESHOLDS.MEDIUM,
        }
        expect(needsConfirmation(result)).toBe(false)
      })

      it('should return false for high confidence', () => {
        const result = {
          l1: 'atomic_action' as const,
          l2: 'create_task' as const,
          confidence: 0.95,
        }
        expect(needsConfirmation(result)).toBe(false)
      })
    })

    describe('canExecuteDirectly', () => {
      it('should return true for high confidence', () => {
        const result = {
          l1: 'atomic_action' as const,
          l2: 'create_task' as const,
          confidence: 0.90,
        }
        expect(canExecuteDirectly(result)).toBe(true)
      })

      it('should return true for exactly HIGH threshold', () => {
        const result = {
          l1: 'atomic_action' as const,
          l2: 'create_task' as const,
          confidence: CONFIDENCE_THRESHOLDS.HIGH,
        }
        expect(canExecuteDirectly(result)).toBe(true)
      })

      it('should return false for below high confidence', () => {
        const result = {
          l1: 'atomic_action' as const,
          l2: 'create_task' as const,
          confidence: 0.80,
        }
        expect(canExecuteDirectly(result)).toBe(false)
      })

      it('should return false for medium confidence', () => {
        const result = {
          l1: 'atomic_action' as const,
          l2: 'create_task' as const,
          confidence: 0.65,
        }
        expect(canExecuteDirectly(result)).toBe(false)
      })
    })
  })

  describe('Classification Result Structure', () => {
    it('should include reasoning in rule match results', () => {
      const result = classifyIntentFast('创建任务')
      expect(result).not.toBeNull()
      expect(result?.reasoning).toBeDefined()
      expect(result?.reasoning).toContain('Matched rule pattern')
    })

    it('should have valid L1 type', () => {
      const result = classifyIntentFast('你好')
      expect(result).not.toBeNull()
      expect([
        'atomic_action',
        'skill_execution',
        'expert_consultation',
        'knowledge_query',
        'casual_chat',
      ]).toContain(result?.l1)
    })

    it('should have confidence between 0 and 1', () => {
      const result = classifyIntentFast('创建项目')
      expect(result).not.toBeNull()
      expect(result?.confidence).toBeGreaterThanOrEqual(0)
      expect(result?.confidence).toBeLessThanOrEqual(1)
    })
  })
})
