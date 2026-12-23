import { AiOperationStatus, ProjectHealth, ProjectStatus, TaskPriority, TaskStatus, type Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import {
  emitDocDeleted,
  emitProjectDeleted,
  emitProjectUpdated,
  emitTaskDeleted,
  emitTaskUpdated,
} from '@/lib/realtime/emitter'
import type {
  ListUndoableOperationsResult,
  PreviewUndoOperationResult,
  UndoOperationResult,
  UndoTurnOperationsResult,
  UndoableOperationSummary,
} from './types'

type TxClient = Prisma.TransactionClient
type TaskCreateData = Parameters<TxClient['task']['create']>[0]['data']
type OperationMutationForUndo = {
  entityType: string | null
  entityId: string | null
  rollback: Prisma.JsonValue
}

function asTaskStatus(value: string | undefined, fallback: TaskStatus): TaskStatus {
  return TaskStatus[value as keyof typeof TaskStatus] ?? fallback
}

function asTaskPriority(value: string | undefined, fallback: TaskPriority): TaskPriority {
  return TaskPriority[value as keyof typeof TaskPriority] ?? fallback
}

function asProjectStatus(value: string | undefined): ProjectStatus | undefined {
  return value ? ProjectStatus[value as keyof typeof ProjectStatus] : undefined
}

function asProjectHealth(value: string | undefined): ProjectHealth | undefined {
  return value ? ProjectHealth[value as keyof typeof ProjectHealth] : undefined
}

type TaskSoftDeleteRollback = {
  kind: 'task_soft_delete'
  taskId: string
}

type TaskRestoreRollback = {
  kind: 'task_restore'
  taskId: string
  subtaskIds?: string[]
}

type TaskRestoreSnapshotRollback = {
  kind: 'task_restore_snapshot'
  taskId: string
  snapshot: TaskSnapshotPayload
}

type TaskSnapshotPayload = {
    title?: string
    description?: string | null
    status?: string
    priority?: string
    number?: number
    estimate?: number | null
    startTime?: string | Date | null
    endTime?: string | Date | null
    dueDate?: string | Date | null
    reminderTime?: string | Date | null
    workspaceId?: string
    projectId?: string | null
    phaseId?: string | null
    cycleId?: string | null // legacy field kept only for old rollback payload compatibility
    assigneeId?: string | null
    order?: number
    isAllDay?: boolean
    complexity?: number
    risk?: number
    timeCost?: number
    isRecurrent?: boolean
    loadScore?: number | null
    deletedAt?: string | Date | null
    deletedByProjectId?: string | null
    assigneeIds?: string[]
}

type ProjectSoftDeleteRollback = {
  kind: 'project_soft_delete'
  projectId: string
}

type ProjectRestoreRollback = {
  kind: 'project_restore'
  projectId: string
}

type ProjectRestoreSnapshotRollback = {
  kind: 'project_restore_snapshot'
  projectId: string
  snapshot: {
    name?: string
    identifier?: string | null
    summary?: string | null
    description?: string | null
    icon?: string | null
    color?: string | null
    status?: string
    health?: string
    priority?: number
    startDate?: string | Date | null
    endDate?: string | Date | null
    clientId?: string | null
    deletedAt?: string | Date | null
  }
}

type DocumentSoftDeleteRollback = {
  kind: 'document_soft_delete'
  documentId: string
}

type DocumentRestoreRollback = {
  kind: 'document_restore'
  documentId: string
}

type ProjectPhaseRestoreSnapshotRollback = {
  kind: 'project_phase_restore_snapshot'
  projectId: string
  phases: Array<{
    id: string
    name: string
    order: number
    status: string
    startDate?: string | Date | null
    endDate?: string | Date | null
  }>
  taskPhaseBindings?: Array<{
    taskId: string
    phaseId: string
  }>
}

type ProjectStructureRestoreSnapshotRollback = {
  kind: 'project_structure_restore_snapshot'
  projectId: string
  snapshot: {
    project?: ProjectRestoreSnapshotRollback['snapshot'] & {
      id?: string
      taskCounter?: number | null
    }
    phases: ProjectPhaseRestoreSnapshotRollback['phases']
    tasks: Array<TaskSnapshotPayload & { id: string; subtasks?: Array<TaskSnapshotPayload & { id: string; subtasks?: unknown[] }> }>
    workspaceTaskCounter?: number | null
    projectTaskCounter?: number | null
  }
}

type RollbackPayload =
  | TaskSoftDeleteRollback
  | TaskRestoreRollback
  | TaskRestoreSnapshotRollback
  | ProjectSoftDeleteRollback
  | ProjectRestoreRollback
  | ProjectRestoreSnapshotRollback
  | DocumentSoftDeleteRollback
  | DocumentRestoreRollback
  | ProjectPhaseRestoreSnapshotRollback
  | ProjectStructureRestoreSnapshotRollback

interface UndoLastOperationParams {
  userId: string
  workspaceId: string
  sessionId?: string
  operationId?: string
  rank?: number
}

interface ListUndoableOperationsParams {
  userId: string
  workspaceId: string
  sessionId?: string
  limit?: number
}

interface PreviewUndoOperationParams {
  userId: string
  workspaceId: string
  sessionId?: string
  operationId?: string
  rank?: number
}

interface UndoOperationsFromTurnParams {
  userId: string
  workspaceId: string
  sessionId: string
  turnId: string
  anchorCreatedAt?: Date
}

function asDate(value: string | Date | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

async function rollbackTaskSoftDelete(tx: TxClient, rollback: TaskSoftDeleteRollback) {
  await tx.task.updateMany({
    where: { id: rollback.taskId, deletedAt: null },
    data: { deletedAt: new Date() },
  })
}

async function rollbackTaskRestore(tx: TxClient, rollback: TaskRestoreRollback) {
  await tx.task.updateMany({
    where: { id: rollback.taskId },
    data: {
      deletedAt: null,
      deletedByProjectId: null,
    },
  })

  if (Array.isArray(rollback.subtaskIds) && rollback.subtaskIds.length > 0) {
    await tx.task.updateMany({
      where: { id: { in: rollback.subtaskIds } },
      data: {
        deletedAt: null,
        deletedByProjectId: null,
      },
    })
  }
}

async function rollbackTaskRestoreSnapshot(tx: TxClient, rollback: TaskRestoreSnapshotRollback) {
  const snapshot = rollback.snapshot

  await tx.task.update({
    where: { id: rollback.taskId },
    data: {
      ...(snapshot.title !== undefined ? { title: snapshot.title } : {}),
      ...(snapshot.description !== undefined ? { description: snapshot.description } : {}),
      ...(snapshot.status !== undefined ? { status: asTaskStatus(snapshot.status, TaskStatus.TODO) } : {}),
      ...(snapshot.priority !== undefined ? { priority: asTaskPriority(snapshot.priority, TaskPriority.NONE) } : {}),
      ...(snapshot.estimate !== undefined ? { estimate: snapshot.estimate } : {}),
      ...(snapshot.startTime !== undefined ? { startTime: asDate(snapshot.startTime) } : {}),
      ...(snapshot.endTime !== undefined ? { endTime: asDate(snapshot.endTime) } : {}),
      ...(snapshot.dueDate !== undefined ? { dueDate: asDate(snapshot.dueDate) } : {}),
      ...(snapshot.reminderTime !== undefined ? { reminderTime: asDate(snapshot.reminderTime) } : {}),
      ...(snapshot.projectId !== undefined ? { projectId: snapshot.projectId } : {}),
      ...(snapshot.phaseId !== undefined ? { phaseId: snapshot.phaseId } : {}),
      ...(snapshot.assigneeId !== undefined ? { assigneeId: snapshot.assigneeId } : {}),
      ...(snapshot.order !== undefined ? { order: snapshot.order } : {}),
      ...(snapshot.isAllDay !== undefined ? { isAllDay: snapshot.isAllDay } : {}),
      ...(snapshot.complexity !== undefined ? { complexity: snapshot.complexity } : {}),
      ...(snapshot.risk !== undefined ? { risk: snapshot.risk } : {}),
      ...(snapshot.timeCost !== undefined ? { timeCost: snapshot.timeCost } : {}),
      ...(snapshot.isRecurrent !== undefined ? { isRecurrent: snapshot.isRecurrent } : {}),
      ...(snapshot.loadScore !== undefined ? { loadScore: snapshot.loadScore } : {}),
      ...(snapshot.deletedAt !== undefined ? { deletedAt: asDate(snapshot.deletedAt) } : {}),
      ...(snapshot.deletedByProjectId !== undefined ? { deletedByProjectId: snapshot.deletedByProjectId } : {}),
    },
  })

  if (snapshot.assigneeIds !== undefined) {
    await tx.taskAssignee.deleteMany({ where: { taskId: rollback.taskId } })

    if (snapshot.assigneeIds.length > 0) {
      await tx.taskAssignee.createMany({
        data: snapshot.assigneeIds.map((userId) => ({
          taskId: rollback.taskId,
          userId,
        })),
        skipDuplicates: true,
      })
    }
  }
}

async function restoreTaskSnapshotTree(
  tx: TxClient,
  snapshot: TaskSnapshotPayload & { id: string; subtasks?: Array<TaskSnapshotPayload & { id: string; subtasks?: unknown[] }> },
  parentId: string | null
) {
  await tx.task.upsert({
    where: { id: snapshot.id },
    create: {
      id: snapshot.id,
      number: snapshot.number ?? 0,
      title: snapshot.title || '未命名任务',
      description: snapshot.description ?? null,
      status: asTaskStatus(snapshot.status, TaskStatus.TODO),
      priority: asTaskPriority(snapshot.priority, TaskPriority.NONE),
      estimate: snapshot.estimate ?? null,
      startTime: asDate(snapshot.startTime),
      endTime: asDate(snapshot.endTime),
      dueDate: asDate(snapshot.dueDate),
      reminderTime: asDate(snapshot.reminderTime),
      projectId: snapshot.projectId ?? null,
      phaseId: snapshot.phaseId ?? null,
      assigneeId: snapshot.assigneeId ?? null,
      parentId,
      order: snapshot.order ?? 0,
      isAllDay: snapshot.isAllDay ?? false,
      complexity: snapshot.complexity ?? 1,
      risk: snapshot.risk ?? 1,
      timeCost: snapshot.timeCost ?? 1,
      isRecurrent: snapshot.isRecurrent ?? false,
      loadScore: snapshot.loadScore ?? null,
      deletedAt: asDate(snapshot.deletedAt),
      deletedByProjectId: snapshot.deletedByProjectId ?? null,
      workspaceId: snapshot.workspaceId as string,
    } satisfies TaskCreateData,
    update: {
      ...(snapshot.title !== undefined ? { title: snapshot.title } : {}),
      ...(snapshot.description !== undefined ? { description: snapshot.description } : {}),
      ...(snapshot.status !== undefined ? { status: asTaskStatus(snapshot.status, TaskStatus.TODO) } : {}),
      ...(snapshot.priority !== undefined ? { priority: asTaskPriority(snapshot.priority, TaskPriority.NONE) } : {}),
      ...(snapshot.number !== undefined ? { number: snapshot.number } : {}),
      ...(snapshot.estimate !== undefined ? { estimate: snapshot.estimate } : {}),
      ...(snapshot.startTime !== undefined ? { startTime: asDate(snapshot.startTime) } : {}),
      ...(snapshot.endTime !== undefined ? { endTime: asDate(snapshot.endTime) } : {}),
      ...(snapshot.dueDate !== undefined ? { dueDate: asDate(snapshot.dueDate) } : {}),
      ...(snapshot.reminderTime !== undefined ? { reminderTime: asDate(snapshot.reminderTime) } : {}),
      ...(snapshot.projectId !== undefined ? { projectId: snapshot.projectId } : {}),
      ...(snapshot.phaseId !== undefined ? { phaseId: snapshot.phaseId } : {}),
      ...(snapshot.assigneeId !== undefined ? { assigneeId: snapshot.assigneeId } : {}),
      parentId,
      ...(snapshot.order !== undefined ? { order: snapshot.order } : {}),
      ...(snapshot.isAllDay !== undefined ? { isAllDay: snapshot.isAllDay } : {}),
      ...(snapshot.complexity !== undefined ? { complexity: snapshot.complexity } : {}),
      ...(snapshot.risk !== undefined ? { risk: snapshot.risk } : {}),
      ...(snapshot.timeCost !== undefined ? { timeCost: snapshot.timeCost } : {}),
      ...(snapshot.isRecurrent !== undefined ? { isRecurrent: snapshot.isRecurrent } : {}),
      ...(snapshot.loadScore !== undefined ? { loadScore: snapshot.loadScore } : {}),
      ...(snapshot.deletedAt !== undefined ? { deletedAt: asDate(snapshot.deletedAt) } : {}),
      ...(snapshot.deletedByProjectId !== undefined ? { deletedByProjectId: snapshot.deletedByProjectId } : {}),
    },
  })

  if (snapshot.assigneeIds !== undefined) {
    await tx.taskAssignee.deleteMany({ where: { taskId: snapshot.id } })
    if (snapshot.assigneeIds.length > 0) {
      await tx.taskAssignee.createMany({
        data: snapshot.assigneeIds.map((userId) => ({ taskId: snapshot.id, userId })),
        skipDuplicates: true,
      })
    }
  }

  for (const subtask of snapshot.subtasks ?? []) {
    await restoreTaskSnapshotTree(tx, subtask as TaskSnapshotPayload & { id: string; subtasks?: Array<TaskSnapshotPayload & { id: string; subtasks?: unknown[] }> }, snapshot.id)
  }
}

async function rollbackProjectSoftDelete(tx: TxClient, rollback: ProjectSoftDeleteRollback) {
  const now = new Date()

  await tx.task.updateMany({
    where: { projectId: rollback.projectId, deletedAt: null },
    data: {
      deletedAt: now,
      deletedByProjectId: rollback.projectId,
    },
  })

  await tx.document.updateMany({
    where: { projectId: rollback.projectId, deletedAt: null },
    data: {
      deletedAt: now,
      deletedByProjectId: rollback.projectId,
    },
  })

  await tx.transaction.updateMany({
    where: { projectId: rollback.projectId, deletedAt: null },
    data: {
      deletedAt: now,
      deletedByProjectId: rollback.projectId,
    },
  })

  await tx.project.update({
    where: { id: rollback.projectId },
    data: { deletedAt: now },
  })
}

async function rollbackProjectRestore(tx: TxClient, rollback: ProjectRestoreRollback) {
  const project = await tx.project.findUnique({
    where: { id: rollback.projectId },
    select: { status: true },
  })

  if (!project) {
    throw new Error('Project not found when restoring')
  }

  await tx.project.update({
    where: { id: rollback.projectId },
    data: {
      deletedAt: null,
      ...(project.status === 'DELETED' ? { status: 'PLANNED' } : {}),
    },
  })

  await tx.task.updateMany({
    where: { projectId: rollback.projectId, deletedByProjectId: rollback.projectId, deletedAt: { not: null } },
    data: { deletedAt: null, deletedByProjectId: null },
  })

  await tx.document.updateMany({
    where: { projectId: rollback.projectId, deletedByProjectId: rollback.projectId, deletedAt: { not: null } },
    data: { deletedAt: null, deletedByProjectId: null },
  })

  await tx.transaction.updateMany({
    where: { projectId: rollback.projectId, deletedByProjectId: rollback.projectId, deletedAt: { not: null } },
    data: { deletedAt: null, deletedByProjectId: null },
  })

  await tx.task.updateMany({
    where: { projectId: rollback.projectId, status: 'DELETED' },
    data: { status: 'TODO' },
  })
}

async function rollbackProjectRestoreSnapshot(tx: TxClient, rollback: ProjectRestoreSnapshotRollback) {
  const snapshot = rollback.snapshot

  await tx.project.update({
    where: { id: rollback.projectId },
    data: {
      ...(snapshot.name !== undefined ? { name: snapshot.name } : {}),
      ...(snapshot.identifier !== undefined ? { identifier: snapshot.identifier } : {}),
      ...(snapshot.summary !== undefined ? { summary: snapshot.summary } : {}),
      ...(snapshot.description !== undefined ? { description: snapshot.description } : {}),
      ...(snapshot.icon !== undefined ? { icon: snapshot.icon } : {}),
      ...(snapshot.color !== undefined ? { color: snapshot.color } : {}),
      ...(snapshot.status !== undefined ? { status: asProjectStatus(snapshot.status) } : {}),
      ...(snapshot.health !== undefined ? { health: asProjectHealth(snapshot.health) } : {}),
      ...(snapshot.priority !== undefined ? { priority: snapshot.priority } : {}),
      ...(snapshot.startDate !== undefined ? { startDate: asDate(snapshot.startDate) } : {}),
      ...(snapshot.endDate !== undefined ? { endDate: asDate(snapshot.endDate) } : {}),
      ...(snapshot.clientId !== undefined ? { clientId: snapshot.clientId } : {}),
      ...(snapshot.deletedAt !== undefined ? { deletedAt: asDate(snapshot.deletedAt) } : {}),
    },
  })
}

async function rollbackDocumentSoftDelete(tx: TxClient, rollback: DocumentSoftDeleteRollback) {
  await tx.document.updateMany({
    where: { id: rollback.documentId, deletedAt: null },
    data: { deletedAt: new Date() },
  })
}

async function rollbackDocumentRestore(tx: TxClient, rollback: DocumentRestoreRollback) {
  await tx.document.updateMany({
    where: { id: rollback.documentId },
    data: {
      deletedAt: null,
      deletedByProjectId: null,
    },
  })
}

async function rollbackProjectPhaseRestoreSnapshot(tx: TxClient, rollback: ProjectPhaseRestoreSnapshotRollback) {
  const phaseIds = rollback.phases.map((phase) => phase.id)

  if (phaseIds.length === 0) {
    await tx.projectPhase.deleteMany({ where: { projectId: rollback.projectId } })
  } else {
    await tx.projectPhase.deleteMany({
      where: {
        projectId: rollback.projectId,
        id: { notIn: phaseIds },
      },
    })

    for (const phase of rollback.phases) {
      await tx.projectPhase.upsert({
        where: { id: phase.id },
        create: {
          id: phase.id,
          projectId: rollback.projectId,
          name: phase.name,
          order: phase.order,
          status: phase.status,
          startDate: asDate(phase.startDate),
          endDate: asDate(phase.endDate),
        },
        update: {
          projectId: rollback.projectId,
          name: phase.name,
          order: phase.order,
          status: phase.status,
          startDate: asDate(phase.startDate),
          endDate: asDate(phase.endDate),
        },
      })
    }
  }

  await tx.task.updateMany({
    where: {
      projectId: rollback.projectId,
      phaseId: { not: null },
    },
    data: { phaseId: null },
  })

  const validPhaseIds = new Set(rollback.phases.map((phase) => phase.id))
  const taskIdsByPhase = new Map<string, string[]>()
  for (const binding of rollback.taskPhaseBindings ?? []) {
    if (!validPhaseIds.has(binding.phaseId)) continue
    const ids = taskIdsByPhase.get(binding.phaseId) ?? []
    ids.push(binding.taskId)
    taskIdsByPhase.set(binding.phaseId, ids)
  }

  for (const [phaseId, taskIds] of taskIdsByPhase.entries()) {
    if (taskIds.length === 0) continue
    await tx.task.updateMany({
      where: {
        projectId: rollback.projectId,
        id: { in: taskIds },
      },
      data: { phaseId },
    })
  }
}

function collectTaskSnapshotIds(
  snapshots: Array<TaskSnapshotPayload & { id: string; subtasks?: Array<TaskSnapshotPayload & { id: string; subtasks?: unknown[] }> }>,
  ids = new Set<string>()
): Set<string> {
  for (const snapshot of snapshots) {
    ids.add(snapshot.id)
    for (const subtask of snapshot.subtasks ?? []) {
      collectTaskSnapshotIds([
        subtask as TaskSnapshotPayload & { id: string; subtasks?: Array<TaskSnapshotPayload & { id: string; subtasks?: unknown[] }> },
      ], ids)
    }
  }

  return ids
}

async function rollbackProjectStructureRestoreSnapshot(tx: TxClient, rollback: ProjectStructureRestoreSnapshotRollback) {
  const snapshot = rollback.snapshot

  if (snapshot.project) {
    await rollbackProjectRestoreSnapshot(tx, {
      kind: 'project_restore_snapshot',
      projectId: rollback.projectId,
      snapshot: snapshot.project,
    })
  }

  await rollbackProjectPhaseRestoreSnapshot(tx, {
    kind: 'project_phase_restore_snapshot',
    projectId: rollback.projectId,
    phases: snapshot.phases,
    taskPhaseBindings: snapshot.tasks
      .flatMap((task) => [
        task,
        ...(task.subtasks ?? []) as Array<TaskSnapshotPayload & { id: string; subtasks?: unknown[] }>,
      ])
      .filter((task): task is TaskSnapshotPayload & { id: string; phaseId: string } => typeof task.phaseId === 'string')
      .map((task) => ({ taskId: task.id, phaseId: task.phaseId })),
  })

  const now = new Date()
  const restoredTaskIds = collectTaskSnapshotIds(snapshot.tasks)
  await tx.task.updateMany({
    where: {
      projectId: rollback.projectId,
      ...(restoredTaskIds.size > 0 ? { id: { notIn: Array.from(restoredTaskIds) } } : {}),
      deletedAt: null,
    },
    data: {
      deletedAt: now,
      deletedByProjectId: rollback.projectId,
    },
  })

  for (const task of snapshot.tasks) {
    await restoreTaskSnapshotTree(tx, task, null)
  }

  if (snapshot.workspaceTaskCounter !== undefined && snapshot.workspaceTaskCounter !== null) {
    const project = await tx.project.findUnique({
      where: { id: rollback.projectId },
      select: { workspaceId: true },
    })
    if (project) {
      await tx.workspace.update({
        where: { id: project.workspaceId },
        data: { taskCounter: snapshot.workspaceTaskCounter },
      })
    }
  }

  if (snapshot.projectTaskCounter !== undefined && snapshot.projectTaskCounter !== null) {
    await tx.project.update({
      where: { id: rollback.projectId },
      data: { taskCounter: snapshot.projectTaskCounter },
    })
  }
}

async function applyRollback(tx: TxClient, rollback: RollbackPayload) {
  switch (rollback.kind) {
    case 'task_soft_delete':
      return rollbackTaskSoftDelete(tx, rollback)
    case 'task_restore':
      return rollbackTaskRestore(tx, rollback)
    case 'task_restore_snapshot':
      return rollbackTaskRestoreSnapshot(tx, rollback)
    case 'project_soft_delete':
      return rollbackProjectSoftDelete(tx, rollback)
    case 'project_restore':
      return rollbackProjectRestore(tx, rollback)
    case 'project_restore_snapshot':
      return rollbackProjectRestoreSnapshot(tx, rollback)
    case 'document_soft_delete':
      return rollbackDocumentSoftDelete(tx, rollback)
    case 'document_restore':
      return rollbackDocumentRestore(tx, rollback)
    case 'project_phase_restore_snapshot':
      return rollbackProjectPhaseRestoreSnapshot(tx, rollback)
    case 'project_structure_restore_snapshot':
      return rollbackProjectStructureRestoreSnapshot(tx, rollback)
    default: {
      const exhaustive: never = rollback
      throw new Error(`Unsupported rollback kind: ${String((exhaustive as { kind?: unknown }).kind)}`)
    }
  }
}

function deriveRefreshHint(
  mutations: OperationMutationForUndo[]
): UndoOperationResult['refresh'] {
  const entityTypes = new Set<string>()
  let taskId: string | undefined
  let projectId: string | undefined

  for (const mutation of mutations) {
    if (mutation.entityType) {
      entityTypes.add(mutation.entityType)
    }

    if (mutation.entityType === 'task' && mutation.entityId && !taskId) {
      taskId = mutation.entityId
    }

    if (
      (mutation.entityType === 'project' || mutation.entityType === 'project_phase') &&
      mutation.entityId &&
      !projectId
    ) {
      projectId = mutation.entityId
    }

    if (mutation.entityType === 'document' && mutation.entityId && !projectId) {
      const rollback = mutation.rollback as Record<string, unknown>
      const rollbackProjectId = typeof rollback.projectId === 'string' ? rollback.projectId : undefined
      if (rollbackProjectId) projectId = rollbackProjectId
    }
  }

  if (entityTypes.size === 0) return { type: 'mixed', taskId, projectId }

  if (entityTypes.size === 1) {
    const single = Array.from(entityTypes)[0]
    if (single === 'task') {
      return { type: taskId ? 'task' : 'tasks', taskId, projectId }
    }
    if (single === 'project' || single === 'project_phase') {
      return { type: 'project', projectId }
    }
    if (single === 'document') {
      return { type: 'document', projectId }
    }
  }

  return { type: 'mixed', taskId, projectId }
}

type UndoRealtimeTaskEvent = {
  type: 'TASK_DELETED' | 'TASK_UPDATED'
  taskId: string
  projectId: string | null
  workspaceId: string | null
}

type UndoRealtimeProjectEvent = {
  type: 'PROJECT_DELETED' | 'PROJECT_UPDATED'
  projectId: string
  workspaceId: string | null
  projectName?: string
}

type UndoRealtimeDocEvent = {
  type: 'DOC_DELETED'
  docId: string
  projectId: string | null
  workspaceId: string | null
  title?: string
}

type UndoRealtimePlan = {
  tasks: UndoRealtimeTaskEvent[]
  projects: UndoRealtimeProjectEvent[]
  docs: UndoRealtimeDocEvent[]
}

function uniqueBy<T>(items: T[], getKey: (item: T) => string): T[] {
  const seen = new Set<string>()
  const unique: T[] = []

  for (const item of items) {
    const key = getKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(item)
  }

  return unique
}

function collectTaskSnapshotIdsForRealtime(
  snapshot: TaskSnapshotPayload & { id?: string; subtasks?: unknown[] },
  ids = new Set<string>()
): Set<string> {
  if (snapshot.id) {
    ids.add(snapshot.id)
  }

  for (const subtask of snapshot.subtasks ?? []) {
    collectTaskSnapshotIdsForRealtime(subtask as TaskSnapshotPayload & { id?: string; subtasks?: unknown[] }, ids)
  }

  return ids
}

function collectUndoRealtimeEventSeeds(mutations: OperationMutationForUndo[]) {
  const taskDeletedIds = new Set<string>()
  const taskUpdatedIds = new Set<string>()
  const projectDeletedIds = new Set<string>()
  const projectUpdatedIds = new Set<string>()
  const docDeletedIds = new Set<string>()

  for (const mutation of mutations) {
    const rollback = mutation.rollback as RollbackPayload

    switch (rollback.kind) {
      case 'task_soft_delete':
        taskDeletedIds.add(rollback.taskId)
        break
      case 'task_restore':
        taskUpdatedIds.add(rollback.taskId)
        for (const subtaskId of rollback.subtaskIds ?? []) {
          taskUpdatedIds.add(subtaskId)
        }
        break
      case 'task_restore_snapshot':
        taskUpdatedIds.add(rollback.taskId)
        break
      case 'project_soft_delete':
        projectDeletedIds.add(rollback.projectId)
        break
      case 'project_restore':
      case 'project_restore_snapshot':
      case 'project_phase_restore_snapshot':
      case 'project_structure_restore_snapshot':
        projectUpdatedIds.add(rollback.projectId)
        break
      case 'document_soft_delete':
        docDeletedIds.add(rollback.documentId)
        break
      case 'document_restore':
        break
      default: {
        const exhaustive: never = rollback
        throw new Error(`Unsupported rollback kind: ${String((exhaustive as { kind?: unknown }).kind)}`)
      }
    }

    if (rollback.kind === 'project_phase_restore_snapshot') {
      for (const binding of rollback.taskPhaseBindings ?? []) {
        taskUpdatedIds.add(binding.taskId)
      }
    }

    if (rollback.kind === 'project_structure_restore_snapshot') {
      for (const task of rollback.snapshot.tasks) {
        for (const taskId of collectTaskSnapshotIdsForRealtime(task)) {
          taskUpdatedIds.add(taskId)
        }
      }
    }
  }

  return {
    taskDeletedIds: Array.from(taskDeletedIds),
    taskUpdatedIds: Array.from(taskUpdatedIds).filter((id) => !taskDeletedIds.has(id)),
    projectDeletedIds: Array.from(projectDeletedIds),
    projectUpdatedIds: Array.from(projectUpdatedIds).filter((id) => !projectDeletedIds.has(id)),
    docDeletedIds: Array.from(docDeletedIds),
  }
}

async function buildUndoRealtimePlan(mutations: OperationMutationForUndo[]): Promise<UndoRealtimePlan> {
  const seeds = collectUndoRealtimeEventSeeds(mutations)

  const [deletedTasks, updatedTasks, deletedProjects, updatedProjects, deletedDocs] = await Promise.all([
    seeds.taskDeletedIds.length > 0
      ? prisma.task.findMany({
        where: { id: { in: seeds.taskDeletedIds } },
        select: { id: true, projectId: true, workspaceId: true },
      })
      : Promise.resolve([]),
    seeds.taskUpdatedIds.length > 0
      ? prisma.task.findMany({
        where: { id: { in: seeds.taskUpdatedIds } },
        select: { id: true, projectId: true, workspaceId: true },
      })
      : Promise.resolve([]),
    seeds.projectDeletedIds.length > 0
      ? prisma.project.findMany({
        where: { id: { in: seeds.projectDeletedIds } },
        select: { id: true, workspaceId: true, name: true },
      })
      : Promise.resolve([]),
    seeds.projectUpdatedIds.length > 0
      ? prisma.project.findMany({
        where: { id: { in: seeds.projectUpdatedIds } },
        select: { id: true, workspaceId: true, name: true },
      })
      : Promise.resolve([]),
    seeds.docDeletedIds.length > 0
      ? prisma.document.findMany({
        where: { id: { in: seeds.docDeletedIds } },
        select: { id: true, projectId: true, workspaceId: true, title: true },
      })
      : Promise.resolve([]),
  ])

  return {
    tasks: uniqueBy([
      ...deletedTasks.map((task) => ({
        type: 'TASK_DELETED' as const,
        taskId: task.id,
        projectId: task.projectId,
        workspaceId: task.workspaceId,
      })),
      ...updatedTasks.map((task) => ({
        type: 'TASK_UPDATED' as const,
        taskId: task.id,
        projectId: task.projectId,
        workspaceId: task.workspaceId,
      })),
    ], (event) => `${event.type}:${event.taskId}`),
    projects: uniqueBy([
      ...deletedProjects.map((project) => ({
        type: 'PROJECT_DELETED' as const,
        projectId: project.id,
        workspaceId: project.workspaceId,
        projectName: project.name,
      })),
      ...updatedProjects.map((project) => ({
        type: 'PROJECT_UPDATED' as const,
        projectId: project.id,
        workspaceId: project.workspaceId,
        projectName: project.name,
      })),
    ], (event) => `${event.type}:${event.projectId}`),
    docs: uniqueBy(
      deletedDocs.map((doc) => ({
        type: 'DOC_DELETED' as const,
        docId: doc.id,
        projectId: doc.projectId,
        workspaceId: doc.workspaceId,
        title: doc.title,
      })),
      (event) => `${event.type}:${event.docId}`
    ),
  }
}

async function emitUndoRealtimePlan(plan: UndoRealtimePlan, actorId: string) {
  try {
    await Promise.all([
      ...plan.tasks.map((event) => (
        event.type === 'TASK_DELETED'
          ? emitTaskDeleted(event.taskId, event.projectId, actorId, 'AI', event.workspaceId ?? undefined)
          : emitTaskUpdated(event.taskId, event.projectId, event.workspaceId, actorId, 'AI', ['rollback'])
      )),
      ...plan.projects.map((event) => (
        event.type === 'PROJECT_DELETED' && event.workspaceId
          ? emitProjectDeleted(event.projectId, event.workspaceId, actorId, 'AI', event.projectName)
          : emitProjectUpdated(event.projectId, actorId, 'AI', ['rollback'])
      )),
      ...plan.docs.map((event) => (
        emitDocDeleted(event.docId, event.projectId, event.workspaceId, actorId, 'AI', event.title)
      )),
    ])
  } catch (error) {
    console.error('[undo-service] Failed to emit realtime events after rollback:', error)
  }
}

function getUndoCandidateWhereBase(params: UndoLastOperationParams): Prisma.AiOperationWhereInput {
  return {
    userId: params.userId,
    workspaceId: params.workspaceId,
    status: AiOperationStatus.APPLIED,
    undoable: true,
    OR: [
      { undoWindowEndsAt: null },
      { undoWindowEndsAt: { gt: new Date() } },
    ],
  }
}

async function pickUndoCandidate(params: UndoLastOperationParams) {
  const whereBase = getUndoCandidateWhereBase(params)

  if (params.operationId) {
    return prisma.aiOperation.findFirst({
      where: {
        ...whereBase,
        id: params.operationId,
      },
      select: { id: true },
    })
  }

  if (typeof params.rank === 'number') {
    const rank = Math.max(1, Math.trunc(params.rank))
    const candidates = await prisma.aiOperation.findMany({
      where: {
        ...whereBase,
        ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: rank,
      select: { id: true },
    })
    return candidates[rank - 1] ?? null
  }

  return prisma.aiOperation.findFirst({
    where: {
      ...whereBase,
      ...(params.sessionId ? { sessionId: params.sessionId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  })
}

function toUndoableSummary(
  operation: {
    id: string
    toolName: string
    createdAt: Date
    undoWindowEndsAt: Date | null
    metadata: Prisma.JsonValue
    _count: { mutations: number }
  },
  rank: number
): UndoableOperationSummary {
  const metadata = operation.metadata as Record<string, unknown> | null
  return {
    rank,
    operationId: operation.id,
    toolName: operation.toolName,
    createdAt: operation.createdAt,
    undoWindowEndsAt: operation.undoWindowEndsAt,
    scope: typeof metadata?.scope === 'string' ? metadata.scope : undefined,
    mutationCount: operation._count.mutations,
  }
}

export async function undoLastOperation(params: UndoLastOperationParams): Promise<UndoOperationResult> {
  const candidate = await pickUndoCandidate(params)

  if (!candidate) {
    return {
      success: false,
      message: '没有可撤销的最近操作。',
    }
  }

  const lock = await prisma.aiOperation.updateMany({
    where: {
      id: candidate.id,
      status: AiOperationStatus.APPLIED,
    },
    data: {
      status: AiOperationStatus.UNDOING,
      errorMessage: null,
    },
  })

  if (lock.count === 0) {
    return {
      success: false,
      message: '该操作正在被处理，请稍后再试。',
      operationId: candidate.id,
    }
  }

  const operation = await prisma.aiOperation.findUnique({
    where: { id: candidate.id },
    include: {
      mutations: {
        orderBy: { order: 'asc' },
        select: {
          entityType: true,
          entityId: true,
          rollback: true,
        },
      },
    },
  })

  if (!operation) {
    return {
      success: false,
      message: '操作记录不存在，无法撤销。',
      operationId: candidate.id,
    }
  }

  try {
    const mutationsInReverse = [...operation.mutations].reverse()
    const realtimePlan = await buildUndoRealtimePlan(operation.mutations)

    await prisma.$transaction(async (tx) => {
      for (const mutation of mutationsInReverse) {
        const rollback = mutation.rollback as RollbackPayload
        await applyRollback(tx, rollback)
      }

      await tx.aiOperation.update({
        where: { id: operation.id },
        data: {
          status: AiOperationStatus.UNDONE,
          undoneAt: new Date(),
          errorMessage: null,
        },
      })
    })

    await emitUndoRealtimePlan(realtimePlan, params.userId)

    return {
      success: true,
      message: '已撤销上一步 AI 操作。',
      operationId: operation.id,
      refresh: deriveRefreshHint(operation.mutations),
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)

    await prisma.aiOperation.update({
      where: { id: operation.id },
      data: {
        status: AiOperationStatus.FAILED,
        errorMessage,
      },
    })

    return {
      success: false,
      message: '撤销失败，请稍后重试。',
      operationId: operation.id,
      error: errorMessage,
    }
  }
}

export async function undoOperationsFromTurn(
  params: UndoOperationsFromTurnParams
): Promise<UndoTurnOperationsResult> {
  const turnOperations = await prisma.aiOperation.findMany({
    where: {
      userId: params.userId,
      workspaceId: params.workspaceId,
      sessionId: params.sessionId,
      turnId: params.turnId,
      status: AiOperationStatus.APPLIED,
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      undoable: true,
      undoWindowEndsAt: true,
      mutations: {
        orderBy: { order: 'asc' },
        select: {
          entityType: true,
          entityId: true,
          rollback: true,
        },
      },
    },
  })

  const anchor = params.anchorCreatedAt
    ? { createdAt: params.anchorCreatedAt }
    : turnOperations.length > 0
      ? null
      : await prisma.aiOperation.findFirst({
      where: {
        userId: params.userId,
        workspaceId: params.workspaceId,
        sessionId: params.sessionId,
        turnId: params.turnId,
      },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    })

  const operationsAfterAnchor = turnOperations.length > 0
    ? turnOperations
    : anchor
      ? await prisma.aiOperation.findMany({
        where: {
          userId: params.userId,
          workspaceId: params.workspaceId,
          sessionId: params.sessionId,
          status: AiOperationStatus.APPLIED,
          createdAt: { gte: anchor.createdAt },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          undoable: true,
          undoWindowEndsAt: true,
          mutations: {
            orderBy: { order: 'asc' },
            select: {
              entityType: true,
              entityId: true,
              rollback: true,
            },
          },
        },
      })
      : []

  const now = new Date()
  const blockedOperations = operationsAfterAnchor.filter((operation) => (
    !operation.undoable ||
    (operation.undoWindowEndsAt !== null && operation.undoWindowEndsAt <= now)
  ))

  if (blockedOperations.length > 0) {
    return {
      success: false,
      message: '这条指令之后存在已不可撤回的操作，无法安全撤回到该位置。',
      operationIds: blockedOperations.map((operation) => operation.id),
      undoneCount: 0,
    }
  }

  const operations = operationsAfterAnchor

  if (operations.length === 0) {
    return {
      success: true,
      message: '这条指令没有可撤回的已生效操作。',
      operationIds: [],
      undoneCount: 0,
    }
  }

  const operationIds = operations.map((operation) => operation.id)
  const lock = await prisma.aiOperation.updateMany({
    where: {
      id: { in: operationIds },
      status: AiOperationStatus.APPLIED,
    },
    data: {
      status: AiOperationStatus.UNDOING,
      errorMessage: null,
    },
  })

  if (lock.count !== operations.length) {
    await prisma.aiOperation.updateMany({
      where: {
        id: { in: operationIds },
        status: AiOperationStatus.UNDOING,
      },
      data: {
        status: AiOperationStatus.APPLIED,
      },
    })

    return {
      success: false,
      message: '部分操作正在被处理，请稍后再试。',
      operationIds,
      undoneCount: 0,
    }
  }

  try {
    const allMutations = operations.flatMap((operation) => operation.mutations)
    const realtimePlan = await buildUndoRealtimePlan(allMutations)

    await prisma.$transaction(async (tx) => {
      for (const operation of operations) {
        for (const mutation of [...operation.mutations].reverse()) {
          const rollback = mutation.rollback as RollbackPayload
          await applyRollback(tx, rollback)
        }

        await tx.aiOperation.update({
          where: { id: operation.id },
          data: {
            status: AiOperationStatus.UNDONE,
            undoneAt: new Date(),
            errorMessage: null,
          },
        })
      }
    })

    await emitUndoRealtimePlan(realtimePlan, params.userId)

    return {
      success: true,
      message: operations.length > 0 ? '已撤回这条指令引起的更改。' : '这条指令没有可撤回的已生效操作。',
      operationIds,
      undoneCount: operations.length,
      refresh: allMutations.length > 0 ? deriveRefreshHint(allMutations) : undefined,
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)

    await prisma.aiOperation.updateMany({
      where: { id: { in: operationIds } },
      data: {
        status: AiOperationStatus.FAILED,
        errorMessage,
      },
    })

    return {
      success: false,
      message: '撤回失败，请稍后重试。',
      operationIds,
      undoneCount: 0,
      error: errorMessage,
    }
  }
}

export async function listUndoableOperations(
  params: ListUndoableOperationsParams
): Promise<ListUndoableOperationsResult> {
  const limit = Math.min(Math.max(params.limit ?? 10, 1), 20)

  const operations = await prisma.aiOperation.findMany({
    where: {
      userId: params.userId,
      workspaceId: params.workspaceId,
      status: AiOperationStatus.APPLIED,
      undoable: true,
      OR: [
        { undoWindowEndsAt: null },
        { undoWindowEndsAt: { gt: new Date() } },
      ],
      ...(params.sessionId ? { sessionId: params.sessionId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      toolName: true,
      createdAt: true,
      undoWindowEndsAt: true,
      metadata: true,
      _count: {
        select: { mutations: true },
      },
    },
  })

  return {
    operations: operations.map((operation, index) => toUndoableSummary(operation, index + 1)),
  }
}

export async function previewUndoOperation(
  params: PreviewUndoOperationParams
): Promise<PreviewUndoOperationResult> {
  const candidate = await pickUndoCandidate({
    userId: params.userId,
    workspaceId: params.workspaceId,
    sessionId: params.sessionId,
    operationId: params.operationId,
    rank: params.rank,
  })

  if (!candidate) {
    return {
      found: false,
      message: '没有找到可撤销的目标操作。',
    }
  }

  const operation = await prisma.aiOperation.findUnique({
    where: { id: candidate.id },
    select: {
      id: true,
      toolName: true,
      createdAt: true,
      undoWindowEndsAt: true,
      metadata: true,
      _count: { select: { mutations: true } },
    },
  })

  if (!operation) {
    return {
      found: false,
      message: '目标操作不存在或已不可撤销。',
    }
  }

  let rank = params.rank
  if (!rank || rank < 1) {
    const whereBase = getUndoCandidateWhereBase({
      userId: params.userId,
      workspaceId: params.workspaceId,
      sessionId: params.sessionId,
      operationId: params.operationId,
      rank: params.rank,
    })
    const newerCount = await prisma.aiOperation.count({
      where: {
        ...whereBase,
        ...(params.sessionId ? { sessionId: params.sessionId } : {}),
        createdAt: { gt: operation.createdAt },
      },
    })
    rank = newerCount + 1
  }

  return {
    found: true,
    message: '已找到待撤销操作，请确认是否执行。',
    operation: toUndoableSummary(operation, rank),
  }
}
