import { AiOperationStatus } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => {
  const tx = {
    task: {
      updateMany: vi.fn(),
    },
    projectPhase: {
      deleteMany: vi.fn(),
      upsert: vi.fn(),
    },
    aiOperation: {
      update: vi.fn(),
    },
  }

  return {
    aiOperation: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    task: {
      findMany: vi.fn(),
    },
    project: {
      findMany: vi.fn(),
    },
    document: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (callback: (trx: typeof tx) => Promise<unknown>) => callback(tx)),
    __tx: tx,
  }
})

const realtimeEmitterMocks = vi.hoisted(() => ({
  emitDocDeleted: vi.fn(),
  emitProjectDeleted: vi.fn(),
  emitProjectUpdated: vi.fn(),
  emitTaskDeleted: vi.fn(),
  emitTaskUpdated: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

vi.mock('@/lib/realtime/emitter', () => realtimeEmitterMocks)

import { listUndoableOperations, previewUndoOperation, undoLastOperation, undoOperationsFromTurn } from '../undo-service'

describe('undo-service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.$transaction.mockImplementation(async (callback: (trx: typeof prismaMock.__tx) => Promise<unknown>) => (
      callback(prismaMock.__tx)
    ))
    prismaMock.aiOperation.findFirst.mockResolvedValue({ id: 'op_1' })
    prismaMock.aiOperation.findMany.mockResolvedValue([])
    prismaMock.aiOperation.count.mockResolvedValue(0)
    prismaMock.aiOperation.updateMany.mockResolvedValue({ count: 1 })
    prismaMock.task.findMany.mockResolvedValue([])
    prismaMock.project.findMany.mockResolvedValue([])
    prismaMock.document.findMany.mockResolvedValue([])
    prismaMock.aiOperation.findUnique.mockResolvedValue({
      id: 'op_1',
      mutations: [
        {
          entityType: 'project_phase',
          entityId: 'project_1',
          rollback: {
            kind: 'project_phase_restore_snapshot',
            projectId: 'project_1',
            phases: [
              {
                id: 'phase_1',
                name: 'Planning',
                order: 0,
                status: 'PLANNED',
                startDate: null,
                endDate: null,
              },
            ],
            taskPhaseBindings: [
              { taskId: 'task_1', phaseId: 'phase_1' },
              { taskId: 'task_2', phaseId: 'phase_1' },
              { taskId: 'task_3', phaseId: 'phase_missing' },
            ],
          },
        },
      ],
    })
    prismaMock.__tx.projectPhase.deleteMany.mockResolvedValue({ count: 0 })
    prismaMock.__tx.projectPhase.upsert.mockResolvedValue({})
    prismaMock.__tx.task.updateMany.mockResolvedValue({ count: 0 })
    prismaMock.__tx.aiOperation.update.mockResolvedValue({})
  })

  it('restores task-phase bindings when undoing phase changes', async () => {
    const result = await undoLastOperation({
      userId: 'user_1',
      workspaceId: 'workspace_1',
      sessionId: 'session_1',
    })

    expect(result.success).toBe(true)

    expect(prismaMock.__tx.task.updateMany).toHaveBeenNthCalledWith(1, {
      where: {
        projectId: 'project_1',
        phaseId: { not: null },
      },
      data: { phaseId: null },
    })

    expect(prismaMock.__tx.task.updateMany).toHaveBeenNthCalledWith(2, {
      where: {
        projectId: 'project_1',
        id: { in: ['task_1', 'task_2'] },
      },
      data: { phaseId: 'phase_1' },
    })

    expect(prismaMock.__tx.aiOperation.update).toHaveBeenCalledWith({
      where: { id: 'op_1' },
      data: {
        status: AiOperationStatus.UNDONE,
        undoneAt: expect.any(Date),
        errorMessage: null,
      },
    })
  })

  it('lists undoable operations in current session by default', async () => {
    prismaMock.aiOperation.findMany.mockResolvedValueOnce([
      {
        id: 'op_1',
        toolName: 'updateTask',
        createdAt: new Date('2026-03-08T10:00:00.000Z'),
        undoWindowEndsAt: new Date('2026-03-09T10:00:00.000Z'),
        metadata: { scope: 'task' },
        _count: { mutations: 1 },
      },
    ])

    const result = await listUndoableOperations({
      userId: 'user_1',
      workspaceId: 'workspace_1',
      sessionId: 'session_1',
    })

    expect(prismaMock.aiOperation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          sessionId: 'session_1',
          status: AiOperationStatus.APPLIED,
          undoable: true,
        }),
        take: 10,
      })
    )
    expect(result.operations).toEqual([
      expect.objectContaining({
        rank: 1,
        operationId: 'op_1',
        toolName: 'updateTask',
        scope: 'task',
        mutationCount: 1,
      }),
    ])
  })

  it('limits undoable operation query size to 20', async () => {
    await listUndoableOperations({
      userId: 'user_1',
      workspaceId: 'workspace_1',
      limit: 200,
    })

    expect(prismaMock.aiOperation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 20,
      })
    )
  })

  it('supports undo by rank when operationId is not provided', async () => {
    prismaMock.aiOperation.findMany.mockResolvedValueOnce([
      { id: 'op_newest' },
      { id: 'op_second' },
    ])
    prismaMock.aiOperation.findUnique.mockResolvedValueOnce({
      id: 'op_second',
      mutations: [],
    })

    const result = await undoLastOperation({
      userId: 'user_1',
      workspaceId: 'workspace_1',
      sessionId: 'session_1',
      rank: 2,
    })

    expect(result.success).toBe(true)
    expect(prismaMock.aiOperation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          sessionId: 'session_1',
          status: AiOperationStatus.APPLIED,
          undoable: true,
        }),
        take: 2,
      })
    )
    expect(prismaMock.aiOperation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'op_second',
        }),
      })
    )
  })

  it('undoes all operations from a turn in reverse order', async () => {
    prismaMock.aiOperation.findMany.mockResolvedValueOnce([
      {
        id: 'op_new',
        undoable: true,
        undoWindowEndsAt: null,
        mutations: [
          {
            entityType: 'task',
            entityId: 'task_new',
            rollback: { kind: 'task_soft_delete', taskId: 'task_new' },
          },
        ],
      },
      {
        id: 'op_old',
        undoable: true,
        undoWindowEndsAt: null,
        mutations: [
          {
            entityType: 'task',
            entityId: 'task_old',
            rollback: { kind: 'task_soft_delete', taskId: 'task_old' },
          },
        ],
      },
    ])
    prismaMock.aiOperation.updateMany.mockResolvedValueOnce({ count: 2 })

    const result = await undoOperationsFromTurn({
      userId: 'user_1',
      workspaceId: 'workspace_1',
      sessionId: 'session_1',
      turnId: 'turn_1',
      anchorCreatedAt: new Date('2026-05-13T08:00:00.000Z'),
    })

    expect(result.success).toBe(true)
    expect(result.operationIds).toEqual(['op_new', 'op_old'])
    expect(result.undoneCount).toBe(2)
    expect(prismaMock.aiOperation.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['op_new', 'op_old'] },
        status: AiOperationStatus.APPLIED,
      },
      data: {
        status: AiOperationStatus.UNDOING,
        errorMessage: null,
      },
    })
    expect(prismaMock.__tx.task.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 'task_new', deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    })
    expect(prismaMock.__tx.task.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: 'task_old', deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    })
  })

  it('emits realtime deletion events after undoing task creation from a turn', async () => {
    prismaMock.aiOperation.findMany.mockResolvedValueOnce([
      {
        id: 'op_new',
        undoable: true,
        undoWindowEndsAt: null,
        mutations: [
          {
            entityType: 'task',
            entityId: 'task_new',
            rollback: { kind: 'task_soft_delete', taskId: 'task_new' },
          },
        ],
      },
    ])
    prismaMock.task.findMany.mockResolvedValueOnce([
      {
        id: 'task_new',
        projectId: 'project_1',
        workspaceId: 'workspace_1',
      },
    ])
    prismaMock.aiOperation.updateMany.mockResolvedValueOnce({ count: 1 })

    const result = await undoOperationsFromTurn({
      userId: 'user_1',
      workspaceId: 'workspace_1',
      sessionId: 'session_1',
      turnId: 'turn_1',
      anchorCreatedAt: new Date('2026-05-13T08:00:00.000Z'),
    })

    expect(result.success).toBe(true)
    expect(realtimeEmitterMocks.emitTaskDeleted).toHaveBeenCalledWith(
      'task_new',
      'project_1',
      'user_1',
      'AI',
      'workspace_1'
    )
  })

  it('uses turn-scoped operations before falling back to later session operations', async () => {
    prismaMock.aiOperation.findMany.mockResolvedValueOnce([
      {
        id: 'op_turn',
        undoable: true,
        undoWindowEndsAt: null,
        mutations: [
          {
            entityType: 'task',
            entityId: 'task_turn',
            rollback: { kind: 'task_soft_delete', taskId: 'task_turn' },
          },
        ],
      },
    ])
    prismaMock.aiOperation.updateMany.mockResolvedValueOnce({ count: 1 })

    const result = await undoOperationsFromTurn({
      userId: 'user_1',
      workspaceId: 'workspace_1',
      sessionId: 'session_1',
      turnId: 'turn_1',
      anchorCreatedAt: new Date('2026-05-13T08:00:00.000Z'),
    })

    expect(result.success).toBe(true)
    expect(result.operationIds).toEqual(['op_turn'])
    expect(prismaMock.aiOperation.findMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.aiOperation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          sessionId: 'session_1',
          turnId: 'turn_1',
          status: AiOperationStatus.APPLIED,
        }),
      })
    )
  })

  it('previews targeted undo before execution', async () => {
    prismaMock.aiOperation.findFirst.mockResolvedValueOnce({ id: 'op_preview' })
    prismaMock.aiOperation.findUnique.mockResolvedValueOnce({
      id: 'op_preview',
      toolName: 'deleteTask',
      createdAt: new Date('2026-03-08T08:00:00.000Z'),
      undoWindowEndsAt: new Date('2026-03-09T08:00:00.000Z'),
      metadata: { scope: 'task' },
      _count: { mutations: 2 },
    })
    prismaMock.aiOperation.count.mockResolvedValueOnce(3)

    const preview = await previewUndoOperation({
      userId: 'user_1',
      workspaceId: 'workspace_1',
      sessionId: 'session_1',
      operationId: 'op_preview',
    })

    expect(preview.found).toBe(true)
    expect(preview.operation).toEqual(
      expect.objectContaining({
        rank: 4,
        operationId: 'op_preview',
        toolName: 'deleteTask',
        scope: 'task',
        mutationCount: 2,
      })
    )
  })
})
