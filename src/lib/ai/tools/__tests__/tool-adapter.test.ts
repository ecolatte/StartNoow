import { beforeEach, describe, expect, it, vi } from 'vitest'

import { adaptToolDefinition } from '../tool-adapter'
import type { ToolDefinition, ToolExecutionContext } from '../types'
import {
  isSupportedWriteTool,
  capturePreState,
  buildOperationResult,
  recordAiOperation,
} from '@/lib/ai/operations'

vi.mock('@/lib/ai/operations', () => ({
  isSupportedWriteTool: vi.fn(() => false),
  capturePreState: vi.fn(async () => null),
  buildOperationResult: vi.fn(() => null),
  recordAiOperation: vi.fn(),
}))

describe('adaptToolDefinition', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isSupportedWriteTool).mockReturnValue(false)
    vi.mocked(capturePreState).mockResolvedValue(null)
    vi.mocked(buildOperationResult).mockReturnValue(null)
  })

  it('treats context-injectable workspaceId as optional in schema', () => {
    const toolDef: ToolDefinition = {
      name: 'testTool',
      description: 'test',
      type: 'atomic',
      parameters: {
        title: { type: 'string', description: 'title', required: true },
        workspaceId: { type: 'string', description: 'workspace', required: true },
      },
      execute: vi.fn(async () => ({ success: true, message: 'ok' })),
    }

    const ctx: ToolExecutionContext = { userId: 'u1', workspaceId: 'w1' }
    const adapted = adaptToolDefinition(toolDef, ctx) as any

    // When workspaceId is available in context, schema should accept tool calls without it.
    expect(adapted.inputSchema.safeParse({ title: 'hello' }).success).toBe(true)
    expect(adapted.inputSchema.safeParse({}).success).toBe(false) // title is still required
  })

  it('injects workspaceId into execute params when omitted', async () => {
    const execute = vi.fn(async (params: Record<string, unknown>) => ({
      success: true,
      message: `workspace=${params.workspaceId}`,
    }))

    const toolDef: ToolDefinition = {
      name: 'testTool',
      description: 'test',
      type: 'atomic',
      parameters: {
        title: { type: 'string', description: 'title', required: true },
        workspaceId: { type: 'string', description: 'workspace', required: true },
      },
      execute: execute as any,
    }

    const ctx: ToolExecutionContext = { userId: 'u1', workspaceId: 'w1' }
    const adapted = adaptToolDefinition(toolDef, ctx)

    // Call execute without workspaceId; adapter should inject it.
    const result = await (adapted as any).execute({ title: 'hello' })
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'w1', title: 'hello' }),
      ctx
    )
    expect(result.success).toBe(true)
  })

  it('parses stringified JSON tool arguments before validation and execution', async () => {
    const execute = vi.fn(async (params: Record<string, unknown>) => ({
      success: true,
      message: `title=${params.title}`,
      data: params,
    }))

    const toolDef: ToolDefinition = {
      name: 'testTool',
      description: 'test',
      type: 'atomic',
      parameters: {
        title: { type: 'string', description: 'title', required: true },
        workspaceId: { type: 'string', description: 'workspace', required: true },
      },
      execute: execute as any,
    }

    const ctx: ToolExecutionContext = { userId: 'u1', workspaceId: 'w1' }
    const adapted = adaptToolDefinition(toolDef, ctx)

    const result = await (adapted as any).execute('{"title":"完整规划"}')

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'w1', title: '完整规划' }),
      ctx
    )
    expect(result.success).toBe(true)
  })

  it('dedupes identical createTask calls within the same context', async () => {
    const execute = vi.fn(async () => ({
      success: true,
      message: 'created',
      data: { id: 't1' },
    }))

    const toolDef: ToolDefinition = {
      name: 'createTask',
      description: 'create',
      type: 'atomic',
      parameters: {
        title: { type: 'string', description: 'title', required: true },
        workspaceId: { type: 'string', description: 'workspace', required: true },
      },
      execute: execute as any,
    }

    const ctx: ToolExecutionContext = { userId: 'u1', workspaceId: 'w1' }
    const adapted = adaptToolDefinition(toolDef, ctx)

    const r1 = await (adapted as any).execute({ title: 'same' })
    const r2 = await (adapted as any).execute({ title: 'same' })

    expect(execute).toHaveBeenCalledTimes(1)
    expect(r2).toEqual(r1)
  })

  it('rejects createTask when the call is actually a project blueprint apply intent', async () => {
    const execute = vi.fn(async () => ({
      success: true,
      message: 'created',
      data: { id: 't1' },
    }))

    const toolDef: ToolDefinition = {
      name: 'createTask',
      description: 'create',
      type: 'atomic',
      parameters: {
        title: { type: 'string', description: 'title', required: true },
        workspaceId: { type: 'string', description: 'workspace', required: true },
      },
      execute: execute as any,
    }

    const ctx: ToolExecutionContext = {
      userId: 'u1',
      workspaceId: 'w1',
      metadata: {
        userMessage: '把刚才的规划写入项目',
        activeRoleId: 'project-manager',
        planningSession: {
          id: 'planning_1',
          workspaceId: 'w1',
          projectId: 'project_1',
          source: 'ai',
          status: 'READY_TO_APPLY',
          applyMode: 'update_existing',
          blueprint: null,
          title: '项目规划',
          lastEventSummary: null,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    }
    const adapted = adaptToolDefinition(toolDef, ctx)

    const result = await (adapted as any).execute({ title: '写入项目' })

    expect(execute).not.toHaveBeenCalled()
    expect(result).toMatchObject({
      success: false,
      data: {
        rejectedTool: 'createTask',
        requiredTool: 'applyProjectBlueprint',
        reason: 'project_blueprint_apply_intent',
      },
    })
  })

  it('injects sourcePlanningSessionId for blueprint apply tools', async () => {
    const execute = vi.fn(async (params: Record<string, unknown>) => ({
      success: true,
      message: 'applied',
      data: params,
    }))

    const toolDef: ToolDefinition = {
      name: 'applyProjectBlueprint',
      description: 'apply',
      type: 'atomic',
      parameters: {
        projectId: { type: 'string', description: 'project' },
        sourcePlanningSessionId: { type: 'string', description: 'planning session' },
        blueprint: {
          type: 'object',
          description: 'blueprint',
          required: true,
          properties: {
            name: { type: 'string', description: 'name', required: true },
          },
        },
      },
      execute: execute as any,
    }

    const ctx: ToolExecutionContext = {
      userId: 'u1',
      workspaceId: 'w1',
      metadata: {
        userMessage: '把刚才的规划写入项目',
        planningSession: {
          id: 'planning_1',
          workspaceId: 'w1',
          projectId: 'project_1',
          source: 'ai',
          status: 'READY_TO_APPLY',
          applyMode: 'update_existing',
          blueprint: null,
          title: '项目规划',
          lastEventSummary: null,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    }
    const adapted = adaptToolDefinition(toolDef, ctx)

    await (adapted as any).execute({ blueprint: { name: '网站改版' } })

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePlanningSessionId: 'planning_1' }),
      ctx
    )
  })

  it('rejects applyProjectBlueprint when the user has not explicitly asked to write the blueprint', async () => {
    const execute = vi.fn(async () => ({
      success: true,
      message: 'applied',
    }))

    const toolDef: ToolDefinition = {
      name: 'applyProjectBlueprint',
      description: 'apply',
      type: 'atomic',
      parameters: {
        projectId: { type: 'string', description: 'project' },
        blueprint: {
          type: 'object',
          description: 'blueprint',
          required: true,
          properties: {
            name: { type: 'string', description: 'name', required: true },
          },
        },
      },
      execute: execute as any,
    }

    const ctx: ToolExecutionContext = {
      userId: 'u1',
      workspaceId: 'w1',
      metadata: {
        userMessage: '还没规划完，继续调整一下第二阶段',
        activeRoleId: 'project-manager',
        planningSession: {
          id: 'planning_1',
          workspaceId: 'w1',
          projectId: 'project_1',
          source: 'ai',
          status: 'READY_TO_APPLY',
          applyMode: 'update_existing',
          blueprint: null,
          title: '项目规划',
          lastEventSummary: null,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    }
    const adapted = adaptToolDefinition(toolDef, ctx)

    const result = await (adapted as any).execute({
      projectId: 'project_1',
      blueprint: { name: '网站改版' },
    })

    expect(execute).not.toHaveBeenCalled()
    expect(result).toMatchObject({
      success: false,
      data: {
        rejectedTool: 'applyProjectBlueprint',
        reason: 'missing_explicit_apply_confirmation',
      },
    })
  })

  it('injects undo metadata when operation is recorded as undoable', async () => {
    vi.mocked(isSupportedWriteTool).mockReturnValue(true)
    vi.mocked(capturePreState).mockResolvedValue(null)
    vi.mocked(buildOperationResult).mockReturnValue({
      undoable: true,
      metadata: { scope: 'task' },
      mutations: [
        {
          order: 0,
          mutationType: 'create_task',
          entityType: 'task',
          entityId: 't1',
          rollback: { kind: 'task_soft_delete', taskId: 't1' } as any,
        },
      ],
    })
    vi.mocked(recordAiOperation).mockResolvedValue({
      id: 'op_1',
      undoable: true,
      undoWindowEndsAt: new Date('2026-01-01T00:00:00.000Z'),
    } as any)

    const toolDef: ToolDefinition = {
      name: 'updateTask',
      description: 'update',
      type: 'atomic',
      parameters: {
        taskId: { type: 'string', description: 'task id', required: true },
      },
      execute: vi.fn(async () => ({
        success: true,
        message: 'updated',
        data: { id: 't1' },
      })),
    }

    const ctx: ToolExecutionContext = { userId: 'u1', workspaceId: 'w1', sessionId: 's1' }
    const adapted = adaptToolDefinition(toolDef, ctx)

    const result = await (adapted as any).execute({ taskId: 't1' })

    expect(result.success).toBe(true)
    expect(result.data._undo.operationId).toBe('op_1')
    expect(result.data._undo.undoable).toBe(true)
    expect(result.navigation?.nextSteps ?? []).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '撤销上一步', prompt: '撤销上一步' }),
      ])
    )
  })
})
