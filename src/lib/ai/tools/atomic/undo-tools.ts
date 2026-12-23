import type { ToolDefinition, ToolExecutionContext, ToolResult } from '../types'
import { buildErrorResult, buildSuccessResult, buildSuccessResultWithNavigation } from '../result-builder'
import { listUndoableOperations, previewUndoOperation, undoLastOperation } from '@/lib/ai/operations'

function formatUndoToolName(toolName: string): string {
  const map: Record<string, string> = {
    createTask: '创建任务',
    updateTask: '更新任务',
    updateTaskSchedule: '更新任务排期',
    applyTaskScheduleShift: '级联调整排期',
    deleteTask: '删除任务',
    batchManageTasks: '批量任务操作',
    createProject: '创建项目',
    updateProject: '更新项目',
    deleteProject: '删除项目',
    manageProjectPhases: '管理阶段',
    createDocument: '创建文档',
    deleteDocument: '删除文档',
  }
  return map[toolName] || toolName
}

export const listUndoableOperationsTool: ToolDefinition = {
  name: 'listUndoableOperations',
  description: '查询最近可撤销的 AI 写操作列表（用于先查看再按 operationId 撤销）。',
  type: 'atomic',
  parameters: {
    limit: {
      type: 'number',
      description: '返回数量，默认 10，最大 20。',
      required: false,
    },
    includeCrossSession: {
      type: 'boolean',
      description: '是否包含其他会话的操作。默认 false（仅当前会话）。',
      required: false,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    const limit = typeof params.limit === 'number' && Number.isFinite(params.limit)
      ? Math.trunc(params.limit)
      : undefined
    const includeCrossSession = params.includeCrossSession === true

    const result = await listUndoableOperations({
      userId: context.userId,
      workspaceId: context.workspaceId,
      sessionId: includeCrossSession ? undefined : context.sessionId,
      limit,
    })

    if (result.operations.length === 0) {
      return buildSuccessResult(
        '当前没有可撤销的操作。',
        {
          operations: [],
        }
      )
    }

    return buildSuccessResult(
      `找到 ${result.operations.length} 条可撤销操作。`,
      {
        operations: result.operations,
      }
    )
  },
}

export const previewUndoOperationTool: ToolDefinition = {
  name: 'previewUndoOperation',
  description: '预览将要撤销的目标操作（按 operationId 或 rank），并返回确认建议。',
  type: 'atomic',
  parameters: {
    operationId: {
      type: 'string',
      description: '可选：指定目标操作 ID。',
      required: false,
    },
    rank: {
      type: 'number',
      description: '可选：目标在可撤销列表中的序号（1 = 最近一条）。',
      required: false,
    },
    includeCrossSession: {
      type: 'boolean',
      description: '是否跨会话查找目标。默认 false（仅当前会话）。',
      required: false,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    const operationId = typeof params.operationId === 'string' && params.operationId.trim()
      ? params.operationId.trim()
      : undefined
    const rank = typeof params.rank === 'number' && Number.isFinite(params.rank)
      ? Math.max(1, Math.trunc(params.rank))
      : undefined
    const includeCrossSession = params.includeCrossSession === true

    const preview = await previewUndoOperation({
      userId: context.userId,
      workspaceId: context.workspaceId,
      sessionId: includeCrossSession ? undefined : context.sessionId,
      operationId,
      rank,
    })

    if (!preview.found || !preview.operation) {
      return buildErrorResult(preview.message)
    }

    const target = preview.operation

    return buildSuccessResultWithNavigation(
      `准备撤销 #${target.rank}：${formatUndoToolName(target.toolName)}。`,
      {
        operation: target,
      },
      {
        action: 'stay',
        followUp: '请确认是否执行撤销',
        nextSteps: [
          {
            label: '确认撤销',
            description: '执行该撤销操作',
            prompt: `确认撤销 operationId:${target.operationId}`,
            icon: 'info',
          },
          {
            label: '先不操作',
            description: '保留当前状态',
            prompt: '先不操作',
            icon: 'info',
          },
        ],
      }
    )
  },
}

export const undoLastOperationTool: ToolDefinition = {
  name: 'undoLastOperation',
  description: '撤销可回滚的 AI 写操作。支持按 operationId 或按 rank（第 N 条）撤销。',
  type: 'atomic',
  parameters: {
    operationId: {
      type: 'string',
      description: '可选：指定要撤销的操作 ID。不传时默认撤销上一步。',
      required: false,
    },
    rank: {
      type: 'number',
      description: '可选：按最近可撤销列表中的序号撤销（1 = 最近一条）。',
      required: false,
    },
    includeCrossSession: {
      type: 'boolean',
      description: '可选：按 rank 撤销时是否跨会话检索。默认 false（仅当前会话）。',
      required: false,
    },
  },
  execute: async (params: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolResult> => {
    const operationId = typeof params.operationId === 'string' && params.operationId.trim()
      ? params.operationId.trim()
      : undefined
    const rank = typeof params.rank === 'number' && Number.isFinite(params.rank)
      ? Math.max(1, Math.trunc(params.rank))
      : undefined
    const includeCrossSession = params.includeCrossSession === true

    const result = await undoLastOperation({
      userId: context.userId,
      workspaceId: context.workspaceId,
      sessionId: includeCrossSession ? undefined : context.sessionId,
      operationId,
      rank,
    })

    if (!result.success) {
      return buildErrorResult(result.message, result.error)
    }

    return buildSuccessResultWithNavigation(
      result.message,
      {
        undoneOperationId: result.operationId,
        _refresh: result.refresh,
      },
      {
        action: 'stay',
      }
    )
  },
}

export const undoTools: ToolDefinition[] = [
  listUndoableOperationsTool,
  previewUndoOperationTool,
  undoLastOperationTool,
]
