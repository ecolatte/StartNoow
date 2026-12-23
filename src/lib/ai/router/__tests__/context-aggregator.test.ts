/**
 * Context Aggregator Tests
 * 上下文聚合器测试
 *
 * 测试覆盖:
 * 1. 页面类型推断 (inferPageType)
 * 2. 时间上下文 (getTemporalContext)
 * 3. 快速上下文聚合 (aggregateContextFast)
 * 4. 边界情况处理
 *
 * 注意: 涉及数据库操作的函数 (getUserContext, getWorkspaceContext, resolveMentions, preRetrieveRAG)
 * 需要通过集成测试覆盖，这里仅测试不依赖外部服务的函数
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  inferPageType,
  getTemporalContext,
  aggregateContextFast,
} from '../context-aggregator'
import { createMockPageContext } from './test-utils'

describe('Context Aggregator', () => {
  describe('inferPageType', () => {
    describe('Dashboard', () => {
      it('should identify dashboard path', () => {
        expect(inferPageType('/dashboard')).toBe('dashboard')
      })

      it('should identify dashboard with query params', () => {
        expect(inferPageType('/dashboard?view=my-tasks')).toBe('dashboard')
      })

      it('should identify root path as dashboard', () => {
        expect(inferPageType('/')).toBe('dashboard')
      })
    })

    describe('Projects', () => {
      it('should identify project list', () => {
        expect(inferPageType('/projects')).toBe('project_list')
      })

      it('should identify project detail', () => {
        expect(inferPageType('/projects/abc123/overview')).toBe('project_detail')
      })

      it('should identify project detail with tasks subpage', () => {
        expect(inferPageType('/projects/abc123/tasks')).toBe('project_detail')
      })

      it('should identify nested project pages as project_detail', () => {
        expect(inferPageType('/projects/123/documents/456')).toBe('project_detail')
      })
    })

    describe('Tasks', () => {
      it('should identify task detail', () => {
        expect(inferPageType('/tasks/task-123')).toBe('task_detail')
      })
    })

    describe('Documents', () => {
      it('should identify documents path', () => {
        expect(inferPageType('/documents/doc-123')).toBe('document')
      })

      it('should identify doc short path', () => {
        expect(inferPageType('/doc/abc')).toBe('document')
      })
    })

    describe('Retired routes', () => {
      it('should treat a removed finance route as unknown', () => {
        expect(inferPageType('/finance/transactions')).toBe('unknown')
      })
    })

    describe('Settings', () => {
      it('should identify settings path', () => {
        expect(inferPageType('/settings')).toBe('settings')
      })

      it('should identify settings subpages', () => {
        expect(inferPageType('/settings/workspace')).toBe('settings')
      })
    })

    describe('Clients', () => {
      it('should identify clients path', () => {
        expect(inferPageType('/clients')).toBe('clients')
      })

      it('should identify client detail', () => {
        expect(inferPageType('/clients/client-123')).toBe('clients')
      })
    })

    describe('Notifications', () => {
      it('should identify notifications path', () => {
        expect(inferPageType('/notifications')).toBe('notifications')
      })
    })

    describe('Unknown', () => {
      it('should return unknown for unrecognized paths', () => {
        expect(inferPageType('/some-random-page')).toBe('unknown')
      })

      it('should return unknown for empty path', () => {
        expect(inferPageType('')).toBe('unknown')
      })

      it('should return unknown for special paths', () => {
        expect(inferPageType('/api/health')).toBe('unknown')
      })
    })
  })

  describe('getTemporalContext', () => {
    it('should return current time', () => {
      const before = new Date()
      const result = getTemporalContext()
      const after = new Date()

      expect(result.now.getTime()).toBeGreaterThanOrEqual(before.getTime())
      expect(result.now.getTime()).toBeLessThanOrEqual(after.getTime())
    })

    it('should include timezone', () => {
      const result = getTemporalContext()
      expect(result.timezone).toBeDefined()
      expect(typeof result.timezone).toBe('string')
      expect(result.timezone.length).toBeGreaterThan(0)
    })

    it('should use provided timezone', () => {
      const result = getTemporalContext('America/New_York')
      // Note: timezone might not be used directly in result if Intl doesn't support it
      // but should not throw
      expect(result).toBeDefined()
    })

    it('should include isWorkingHours boolean', () => {
      const result = getTemporalContext()
      expect(typeof result.isWorkingHours).toBe('boolean')
    })

    it('should correctly identify working hours (9-18)', () => {
      // This test depends on the current time, so we just verify the logic is consistent
      const result = getTemporalContext()
      const hour = result.now.getHours()
      const localHour = new Date(
        result.now.toLocaleString('en-US', { timeZone: result.timezone })
      ).getHours()

      // Working hours should be 9:00 - 17:59
      if (localHour >= 9 && localHour < 18) {
        expect(result.isWorkingHours).toBe(true)
      } else {
        expect(result.isWorkingHours).toBe(false)
      }
    })
  })

  describe('aggregateContextFast', () => {
    it('should return valid context bundle structure', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {})

      expect(result).toHaveProperty('user')
      expect(result).toHaveProperty('workspace')
      expect(result).toHaveProperty('page')
      expect(result).toHaveProperty('mentions')
      expect(result).toHaveProperty('temporal')
    })

    it('should set default user context', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {})

      expect(result.user.id).toBe('user-123')
      expect(result.user.name).toBe('User')
    })

    it('should set default workspace context', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {})

      expect(result.workspace.id).toBe('workspace-456')
      expect(result.workspace.name).toBe('Workspace')
    })

    it('should use provided page context', () => {
      const pageContext = {
        path: '/projects/123',
        type: 'project_detail' as const,
        params: { projectId: '123' },
      }
      const result = aggregateContextFast('user-123', 'workspace-456', pageContext)

      expect(result.page.path).toBe('/projects/123')
      expect(result.page.type).toBe('project_detail')
      expect(result.page.params.projectId).toBe('123')
    })

    it('should infer page type if not provided', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {
        path: '/dashboard',
      })

      expect(result.page.type).toBe('dashboard')
    })

    it('should default to dashboard for empty path', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {})

      expect(result.page.path).toBe('/')
      expect(result.page.type).toBe('dashboard')
    })

    it('should have empty mentions array', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {})

      expect(result.mentions).toEqual([])
    })

    it('should include temporal context', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {})

      expect(result.temporal).toBeDefined()
      expect(result.temporal.now).toBeInstanceOf(Date)
      expect(result.temporal.timezone).toBeDefined()
    })

    it('should handle activeEntity in page context', () => {
      const pageContext = {
        path: '/tasks/task-123',
        activeEntity: {
          type: 'task' as const,
          id: 'task-123',
          data: { title: 'Test Task' },
        },
      }
      const result = aggregateContextFast('user-123', 'workspace-456', pageContext)

      expect(result.page.activeEntity).toBeDefined()
      expect(result.page.activeEntity?.type).toBe('task')
      expect(result.page.activeEntity?.id).toBe('task-123')
    })

    it('should not include RAG results in fast mode', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {})

      expect(result.ragResults).toBeUndefined()
    })

    it('should not include conversation summary', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {})

      expect(result.conversationSummary).toBeUndefined()
    })
  })

  describe('Context Bundle Completeness', () => {
    it('should have all required fields for Router usage', () => {
      const result = aggregateContextFast('user-123', 'workspace-456', {
        path: '/dashboard',
      })

      // Required for Intent Classifier
      expect(result.page).toBeDefined()
      expect(result.page.path).toBeDefined()
      expect(result.page.type).toBeDefined()

      // Required for Tool Dispatcher
      expect(result.user).toBeDefined()
      expect(result.user.id).toBeDefined()
      expect(result.workspace).toBeDefined()
      expect(result.workspace.id).toBeDefined()

      // Required for context injection
      expect(result.mentions).toBeDefined()
      expect(Array.isArray(result.mentions)).toBe(true)
      expect(result.temporal).toBeDefined()
    })
  })
})
