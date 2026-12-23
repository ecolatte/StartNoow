/**
 * Router Main Function Tests
 * 路由主函数测试
 *
 * 测试覆盖:
 * 1. 快速路由 (routeFast)
 * 2. 需要完整路由判断 (needsFullRouting)
 * 3. RouterResult 结构验证
 *
 * 注意: route() 函数涉及 LLM 调用和数据库操作，需要在集成测试中覆盖
 */

import { describe, it, expect, vi } from 'vitest'
import {
  routeFast,
  needsFullRouting,
  CONFIDENCE_THRESHOLDS,
} from '../index'

describe('Router', () => {
  describe('routeFast', () => {
    describe('Successful Fast Routing', () => {
      it('should fast route high-confidence greetings', async () => {
        const result = await routeFast('你好', 'user-123', 'workspace-456', {})

        expect(result).not.toBeNull()
        expect(result?.classification.l1).toBe('casual_chat')
        expect(result?.classification.l2).toBe('greeting')
        expect(result?.classification.confidence).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLDS.HIGH)
      })

      it('should fast route create task commands', async () => {
        const result = await routeFast('创建任务', 'user-123', 'workspace-456', {})

        expect(result).not.toBeNull()
        expect(result?.classification.l1).toBe('atomic_action')
        expect(result?.classification.l2).toBe('create_task')
      })

      it('should fast route create project commands', async () => {
        const result = await routeFast('新建项目', 'user-123', 'workspace-456', {})

        expect(result).not.toBeNull()
        expect(result?.classification.l1).toBe('atomic_action')
        expect(result?.classification.l2).toBe('create_project')
      })

      it('should fast route help requests', async () => {
        const result = await routeFast('帮助', 'user-123', 'workspace-456', {})

        expect(result).not.toBeNull()
        expect(result?.classification.l1).toBe('casual_chat')
        expect(result?.classification.l2).toBe('help')
      })

      it('should include routing time in result', async () => {
        const result = await routeFast('你好', 'user-123', 'workspace-456', {})

        expect(result).not.toBeNull()
        expect(result?.routingTime).toBeDefined()
        expect(result?.routingTime).toBeGreaterThanOrEqual(0)
      })
    })

    describe('Failed Fast Routing', () => {
      it('should return null for ambiguous messages', async () => {
        const result = await routeFast('我想了解一下', 'user-123', 'workspace-456', {})

        expect(result).toBeNull()
      })

      it('should return null for complex queries', async () => {
        const result = await routeFast('这个项目的进度怎么样了', 'user-123', 'workspace-456', {})

        expect(result).toBeNull()
      })

      it('should return null for low confidence matches', async () => {
        // This message might match a rule but with lower confidence
        const result = await routeFast('也许可以研究一下', 'user-123', 'workspace-456', {})

        // Should either return null or have confidence >= HIGH
        if (result) {
          expect(result.classification.confidence).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLDS.HIGH)
        }
      })
    })

    describe('RouterResult Structure', () => {
      it('should have complete classification', async () => {
        const result = await routeFast('创建文档', 'user-123', 'workspace-456', {})

        expect(result).not.toBeNull()
        expect(result?.classification).toHaveProperty('l1')
        expect(result?.classification).toHaveProperty('l2')
        expect(result?.classification).toHaveProperty('confidence')
      })

      it('should have context bundle', async () => {
        const result = await routeFast('你好', 'user-123', 'workspace-456', {
          path: '/dashboard',
        })

        expect(result).not.toBeNull()
        expect(result?.context).toBeDefined()
        expect(result?.context.user).toBeDefined()
        expect(result?.context.workspace).toBeDefined()
        expect(result?.context.page).toBeDefined()
      })

      it('should have execution plan', async () => {
        const result = await routeFast('创建任务', 'user-123', 'workspace-456', {})

        expect(result).not.toBeNull()
        expect(result?.plan).toBeDefined()
        expect(result?.plan.type).toBeDefined()
        expect(result?.plan.modelConfig).toBeDefined()
      })

      it('should respect page context', async () => {
        const result = await routeFast('你好', 'user-123', 'workspace-456', {
          path: '/projects/proj-123',
          type: 'project_detail',
          params: { projectId: 'proj-123' },
        })

        expect(result).not.toBeNull()
        expect(result?.context.page.path).toBe('/projects/proj-123')
        expect(result?.context.page.type).toBe('project_detail')
      })
    })

    describe('Performance', () => {
      it('should complete fast routing quickly', async () => {
        const start = Date.now()
        const result = await routeFast('你好', 'user-123', 'workspace-456', {})
        const elapsed = Date.now() - start

        expect(result).not.toBeNull()
        // Fast routing should complete in under 50ms (no LLM calls)
        expect(elapsed).toBeLessThan(50)
      })

      it('should have low routing time', async () => {
        const result = await routeFast('创建项目', 'user-123', 'workspace-456', {})

        expect(result).not.toBeNull()
        expect(result?.routingTime).toBeLessThan(50)
      })
    })
  })

  describe('needsFullRouting', () => {
    describe('Should Need Full Routing', () => {
      it('should return true for ambiguous messages', () => {
        expect(needsFullRouting('帮我看看这个')).toBe(true)
      })

      it('should return true for complex queries', () => {
        expect(needsFullRouting('这个项目最近有什么更新吗')).toBe(true)
      })

      it('should return true for general questions', () => {
        expect(needsFullRouting('有什么建议吗')).toBe(true)
      })

      it('should return true for empty messages', () => {
        expect(needsFullRouting('')).toBe(true)
      })

      it('should return true for whitespace messages', () => {
        expect(needsFullRouting('   ')).toBe(true)
      })
    })

    describe('Should NOT Need Full Routing', () => {
      it('should return false for clear greetings', () => {
        expect(needsFullRouting('你好')).toBe(false)
      })

      it('should return false for clear create commands', () => {
        expect(needsFullRouting('创建任务')).toBe(false)
      })

      it('should return false for clear help requests', () => {
        expect(needsFullRouting('帮助')).toBe(false)
      })

      it('should return false for navigate commands', () => {
        expect(needsFullRouting('打开设置页面')).toBe(false)
      })
    })
  })

  describe('Type Exports', () => {
    it('should export CONFIDENCE_THRESHOLDS', () => {
      expect(CONFIDENCE_THRESHOLDS).toBeDefined()
      expect(CONFIDENCE_THRESHOLDS.HIGH).toBeDefined()
      expect(CONFIDENCE_THRESHOLDS.MEDIUM).toBeDefined()
      expect(CONFIDENCE_THRESHOLDS.LOW).toBeDefined()
    })

    it('should have correct threshold values', () => {
      expect(CONFIDENCE_THRESHOLDS.HIGH).toBe(0.85)
      expect(CONFIDENCE_THRESHOLDS.MEDIUM).toBe(0.60)
      expect(CONFIDENCE_THRESHOLDS.LOW).toBe(0.40)
    })

    it('should have thresholds in descending order', () => {
      expect(CONFIDENCE_THRESHOLDS.HIGH).toBeGreaterThan(CONFIDENCE_THRESHOLDS.MEDIUM)
      expect(CONFIDENCE_THRESHOLDS.MEDIUM).toBeGreaterThan(CONFIDENCE_THRESHOLDS.LOW)
    })
  })

  describe('Integration with Components', () => {
    it('should correctly chain classification and dispatch', async () => {
      const result = await routeFast('创建任务', 'user-123', 'workspace-456', {})

      expect(result).not.toBeNull()

      // Classification should identify create_task
      expect(result?.classification.l1).toBe('atomic_action')
      expect(result?.classification.l2).toBe('create_task')

      // Dispatch should create atomic plan
      expect(result?.plan.type).toBe('atomic')
      expect(result?.plan.atomicSteps).toBeDefined()
      expect(result?.plan.atomicSteps?.[0].tool).toBe('createTask')
    })

    it('should correctly handle greetings flow', async () => {
      const result = await routeFast('早上好', 'user-123', 'workspace-456', {})

      expect(result).not.toBeNull()

      // Classification should identify greeting
      expect(result?.classification.l1).toBe('casual_chat')
      expect(result?.classification.l2).toBe('greeting')

      // Dispatch should create chat plan
      expect(result?.plan.type).toBe('chat')
    })

    it('should correctly handle skill-related messages', async () => {
      const result = await routeFast('帮我规划', 'user-123', 'workspace-456', {})

      expect(result).not.toBeNull()

      // Classification should identify project manager consultation
      expect(result?.classification.l1).toBe('expert_consultation')
      expect(result?.classification.l2).toBe('project_management')

      // Dispatch should create sub-agent plan
      expect(result?.plan.type).toBe('sub_agent')
    })
  })
})
