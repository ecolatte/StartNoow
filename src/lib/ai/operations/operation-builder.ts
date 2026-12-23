import { prisma } from '@/lib/prisma'
import type { ToolExecutionContext } from '@/lib/ai/tools/types'
import type { OperationBuildResult } from './types'

const SUPPORTED_WRITE_TOOLS = new Set([
  'createTask',
  'confirmAiEngineeringTaskProposal',
  'updateTask',
  'updateTaskSchedule',
  'applyTaskScheduleShift',
  'deleteTask',
  'batchManageTasks',
  'createProject',
  'updateProject',
  'deleteProject',
  'applyProjectBlueprint',
  'manageProjectPhases',
  'createDocument',
  'deleteDocument',
])

function toPlainJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function getFromRecord<T = unknown>(obj: unknown, path: string[]): T | undefined {
  let current: any = obj
  for (const key of path) {
    if (!current || typeof current !== 'object' || !(key in current)) return undefined
    current = current[key]
  }
  return current as T
}

function pickTaskSnapshot(task: any) {
  if (!task) return null
  return {
    id: task.id,
    number: task.number,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    estimate: task.estimate,
    startTime: task.startTime,
    endTime: task.endTime,
    dueDate: task.dueDate,
    reminderTime: task.reminderTime,
    workspaceId: task.workspaceId,
    projectId: task.projectId,
    phaseId: task.phaseId,
    assigneeId: task.assigneeId,
    order: task.order,
    isAllDay: task.isAllDay,
    complexity: task.complexity,
    risk: task.risk,
    timeCost: task.timeCost,
    isRecurrent: task.isRecurrent,
    loadScore: task.loadScore,
    deletedAt: task.deletedAt,
    deletedByProjectId: task.deletedByProjectId,
    assigneeIds: Array.isArray(task.assignees) ? task.assignees.map((assignee: { userId: string }) => assignee.userId) : [],
  }
}

function pickProjectSnapshot(project: any) {
  if (!project) return null
  return {
    id: project.id,
    name: project.name,
    identifier: project.identifier,
    summary: project.summary,
    description: project.description,
    icon: project.icon,
    color: project.color,
    status: project.status,
    health: project.health,
    priority: project.priority,
    startDate: project.startDate,
    endDate: project.endDate,
    clientId: project.clientId,
    deletedAt: project.deletedAt,
  }
}

function pickPhaseSnapshot(phases: any[]) {
  return phases.map((phase) => ({
    id: phase.id,
    projectId: phase.projectId,
    name: phase.name,
    order: phase.order,
    status: phase.status,
    startDate: phase.startDate,
    endDate: phase.endDate,
  }))
}

function pickTaskTreeSnapshot(task: any) {
  if (!task) return null

  return {
    ...pickTaskSnapshot(task),
    subtasks: Array.isArray(task.subtasks)
      ? task.subtasks.map((subtask: any) => pickTaskTreeSnapshot(subtask)).filter(Boolean)
      : [],
  }
}

export interface OperationPreState {
  task?: ReturnType<typeof pickTaskSnapshot>
  taskSubtaskIds?: string[]
  project?: ReturnType<typeof pickProjectSnapshot>
  document?: { id: string; deletedAt: Date | null }
  phases?: Array<ReturnType<typeof pickPhaseSnapshot>[number]>
  batchTaskMap?: Record<string, ReturnType<typeof pickTaskSnapshot>>
  batchTaskSubtaskMap?: Record<string, string[]>
  phaseTaskBindings?: Array<{ taskId: string; phaseId: string }>
  projectStructure?: {
    project?: ReturnType<typeof pickProjectSnapshot>
    phases: Array<ReturnType<typeof pickPhaseSnapshot>[number]>
    tasks: Array<ReturnType<typeof pickTaskTreeSnapshot>>
    workspaceTaskCounter?: number | null
    projectTaskCounter?: number | null
  }
}

export function isSupportedWriteTool(toolName: string): boolean {
  return SUPPORTED_WRITE_TOOLS.has(toolName)
}

export async function capturePreState(
  toolName: string,
  params: Record<string, unknown>,
  context: ToolExecutionContext
): Promise<OperationPreState | null> {
  try {
    switch (toolName) {
      case 'updateTask': {
        const taskId = typeof params.taskId === 'string' ? params.taskId : null
        if (!taskId) return null
        const task = await prisma.task.findUnique({
          where: { id: taskId },
          include: {
            assignees: { select: { userId: true } },
          },
        })
        return task ? { task: pickTaskSnapshot(task) } : null
      }
      case 'updateTaskSchedule': {
        const taskId = typeof params.taskId === 'string' ? params.taskId : null
        if (!taskId) return null
        const task = await prisma.task.findUnique({
          where: { id: taskId },
          include: {
            assignees: { select: { userId: true } },
          },
        })
        return task ? { task: pickTaskSnapshot(task) } : null
      }
      case 'applyTaskScheduleShift': {
        const rawChanges = Array.isArray(params.changes) ? params.changes : []
        const taskIds = rawChanges
          .map((change) => change && typeof change === 'object' && typeof (change as { taskId?: unknown }).taskId === 'string'
            ? (change as { taskId: string }).taskId
            : null)
          .filter((id): id is string => Boolean(id))

        if (taskIds.length === 0) {
          const anchorTaskId = typeof params.anchorTaskId === 'string' ? params.anchorTaskId : null
          const anchor = anchorTaskId
            ? await prisma.task.findUnique({
              where: { id: anchorTaskId },
              select: { projectId: true, workspaceId: true, phaseId: true, order: true, startTime: true },
            })
            : null

          if (!anchor?.projectId) return null

          const tasks = await prisma.task.findMany({
            where: {
              projectId: anchor.projectId,
              workspaceId: context.workspaceId,
              parentId: null,
              deletedAt: null,
              status: { notIn: ['DONE', 'ARCHIVED', 'DELETED'] },
            },
            include: {
              assignees: { select: { userId: true } },
            },
          })
          const batchTaskMap: Record<string, ReturnType<typeof pickTaskSnapshot>> = {}
          tasks.forEach((task) => {
            const snapshot = pickTaskSnapshot(task)
            if (snapshot) batchTaskMap[task.id] = snapshot
          })
          return { batchTaskMap }
        }

        const tasks = await prisma.task.findMany({
          where: { id: { in: taskIds } },
          include: {
            assignees: { select: { userId: true } },
          },
        })
        const batchTaskMap: Record<string, ReturnType<typeof pickTaskSnapshot>> = {}
        tasks.forEach((task) => {
          const snapshot = pickTaskSnapshot(task)
          if (snapshot) batchTaskMap[task.id] = snapshot
        })
        return { batchTaskMap }
      }
      case 'deleteTask': {
        const taskId = typeof params.taskId === 'string' ? params.taskId : null
        if (!taskId) return null
        const [task, subtasks] = await Promise.all([
          prisma.task.findUnique({
            where: { id: taskId },
            include: {
              assignees: { select: { userId: true } },
            },
          }),
          prisma.task.findMany({
            where: {
              parentId: taskId,
              deletedAt: null,
            },
            select: { id: true },
          }),
        ])
        if (!task) return null
        return {
          task: pickTaskSnapshot(task),
          taskSubtaskIds: subtasks.map((subtask) => subtask.id),
        }
      }
      case 'batchManageTasks': {
        const operations = Array.isArray(params.operations) ? params.operations as any[] : []
        const taskIds = operations
          .filter((op) => op && typeof op === 'object' && (op.action === 'update' || op.action === 'delete'))
          .map((op) => (typeof op.taskId === 'string' ? op.taskId : null))
          .filter((id): id is string => !!id)
        const deleteTaskIds = operations
          .filter((op) => op && typeof op === 'object' && op.action === 'delete')
          .map((op) => (typeof op.taskId === 'string' ? op.taskId : null))
          .filter((id): id is string => !!id)

        if (taskIds.length === 0) return null

        const [tasks, subtasks] = await Promise.all([
          prisma.task.findMany({
            where: { id: { in: taskIds } },
            include: {
              assignees: { select: { userId: true } },
            },
          }),
          deleteTaskIds.length > 0
            ? prisma.task.findMany({
              where: {
                parentId: { in: deleteTaskIds },
                deletedAt: null,
              },
              select: {
                id: true,
                parentId: true,
              },
            })
            : Promise.resolve([] as Array<{ id: string; parentId: string | null }>),
        ])
        const batchTaskMap: Record<string, ReturnType<typeof pickTaskSnapshot>> = {}
        tasks.forEach((task) => {
          const snapshot = pickTaskSnapshot(task)
          if (snapshot) batchTaskMap[task.id] = snapshot
        })
        const batchTaskSubtaskMap: Record<string, string[]> = {}
        subtasks.forEach((subtask) => {
          if (!subtask.parentId) return
          if (!batchTaskSubtaskMap[subtask.parentId]) batchTaskSubtaskMap[subtask.parentId] = []
          batchTaskSubtaskMap[subtask.parentId].push(subtask.id)
        })
        return { batchTaskMap, batchTaskSubtaskMap }
      }
      case 'updateProject': {
        const projectId = typeof params.projectId === 'string' ? params.projectId : null
        if (!projectId) return null
        const project = await prisma.project.findUnique({ where: { id: projectId } })
        return project ? { project: pickProjectSnapshot(project) } : null
      }
      case 'manageProjectPhases': {
        const projectId = typeof params.projectId === 'string' ? params.projectId : null
        if (!projectId) return null
        const [phases, phaseTasks] = await Promise.all([
          prisma.projectPhase.findMany({
            where: { projectId },
            orderBy: { order: 'asc' },
          }),
          prisma.task.findMany({
            where: {
              projectId,
              phaseId: { not: null },
            },
            select: {
              id: true,
              phaseId: true,
            },
          }),
        ])
        return {
          phases: pickPhaseSnapshot(phases),
          phaseTaskBindings: phaseTasks
            .filter((task): task is { id: string; phaseId: string } => typeof task.phaseId === 'string')
            .map((task) => ({ taskId: task.id, phaseId: task.phaseId })),
        }
      }
      case 'applyProjectBlueprint': {
        const projectId = typeof params.projectId === 'string' ? params.projectId : null
        if (!projectId) return null
        const [project, phases, tasks, workspace] = await Promise.all([
          prisma.project.findUnique({
            where: { id: projectId },
            select: { id: true, name: true, identifier: true, summary: true, description: true, icon: true, color: true, status: true, health: true, priority: true, startDate: true, endDate: true, clientId: true, deletedAt: true, taskCounter: true },
          }),
          prisma.projectPhase.findMany({
            where: { projectId },
            orderBy: { order: 'asc' },
          }),
          prisma.task.findMany({
            where: {
              projectId,
              parentId: null,
              deletedAt: null,
              status: { not: 'DELETED' },
            },
            orderBy: { order: 'asc' },
            include: {
              assignees: { select: { userId: true } },
              subtasks: {
                orderBy: { order: 'asc' },
                where: {
                  deletedAt: null,
                  status: { not: 'DELETED' },
                },
                include: {
                  assignees: { select: { userId: true } },
                  subtasks: {
                    orderBy: { order: 'asc' },
                    where: {
                      deletedAt: null,
                      status: { not: 'DELETED' },
                    },
                    include: {
                      assignees: { select: { userId: true } },
                    },
                  },
                },
              },
            },
          }),
          prisma.workspace.findUnique({
            where: { id: context.workspaceId },
            select: { taskCounter: true },
          }),
        ])

        return {
          projectStructure: {
            project: project ? pickProjectSnapshot(project) : null,
            phases: pickPhaseSnapshot(phases),
            tasks: tasks.map((task) => pickTaskTreeSnapshot(task)).filter(Boolean),
            workspaceTaskCounter: workspace?.taskCounter ?? null,
            projectTaskCounter: project?.taskCounter ?? null,
          },
        }
      }
      case 'deleteDocument': {
        const documentId = typeof params.documentId === 'string' ? params.documentId : null
        if (!documentId) return null
        const doc = await prisma.document.findUnique({ where: { id: documentId }, select: { id: true, deletedAt: true } })
        return doc ? { document: doc } : null
      }
      default:
        return null
    }
  } catch {
    return null
  }
}

export function buildOperationResult(
  toolName: string,
  params: Record<string, unknown>,
  result: Record<string, any>,
  preState: OperationPreState | null,
  context: ToolExecutionContext
): OperationBuildResult | null {
  const data = result?.data

  switch (toolName) {
    case 'createTask':
    case 'confirmAiEngineeringTaskProposal': {
      const taskId =
        getFromRecord<string>(data, ['id']) ||
        getFromRecord<string>(data, ['task', 'id']) ||
        getFromRecord<string>(data, ['createdTask', 'id'])

      if (!taskId) return { undoable: false, metadata: { reason: 'missing_task_id' }, mutations: [] }

      return {
        undoable: true,
        metadata: { scope: 'task' },
        mutations: [
          {
            order: 0,
            mutationType: 'create_task',
            entityType: 'task',
            entityId: taskId,
            rollback: { kind: 'task_soft_delete', taskId },
          },
        ],
      }
    }

    case 'updateTask':
    case 'updateTaskSchedule': {
      const taskId = typeof params.taskId === 'string' ? params.taskId : undefined
      if (!taskId || !preState?.task) {
        return { undoable: false, metadata: { reason: 'missing_task_snapshot' }, mutations: [] }
      }

      return {
        undoable: true,
        metadata: { scope: 'task' },
        mutations: [
          {
            order: 0,
            mutationType: 'update_task',
            entityType: 'task',
            entityId: taskId,
            rollback: {
              kind: 'task_restore_snapshot',
              taskId,
              snapshot: toPlainJson(preState.task),
            },
            before: toPlainJson(preState.task),
          },
        ],
      }
    }

    case 'applyTaskScheduleShift': {
      const results = Array.isArray(data?.results) ? data.results : []
      const mutations: OperationBuildResult['mutations'] = []
      let order = 0

      for (const item of results) {
        if (!item?.success || typeof item.taskId !== 'string') continue
        const snapshot = preState?.batchTaskMap?.[item.taskId]
        if (!snapshot) continue

        mutations.push({
          order: order++,
          mutationType: 'shift_task_schedule',
          entityType: 'task',
          entityId: item.taskId,
          rollback: { kind: 'task_restore_snapshot', taskId: item.taskId, snapshot: toPlainJson(snapshot) },
          before: toPlainJson(snapshot),
        })
      }

      return {
        undoable: mutations.length > 0,
        metadata: { scope: 'task_schedule_shift' },
        mutations,
      }
    }

    case 'deleteTask': {
      const taskId =
        getFromRecord<string>(data, ['deletedTask', 'id']) ||
        (typeof params.taskId === 'string' ? params.taskId : undefined) ||
        preState?.task?.id ||
        undefined

      if (!taskId) {
        return { undoable: false, metadata: { reason: 'missing_task_id' }, mutations: [] }
      }

      return {
        undoable: true,
        metadata: { scope: 'task' },
        mutations: [
          {
            order: 0,
            mutationType: 'delete_task',
            entityType: 'task',
            entityId: taskId,
            rollback: {
              kind: 'task_restore',
              taskId,
              subtaskIds: preState?.taskSubtaskIds ?? [],
            },
          },
        ],
      }
    }

    case 'batchManageTasks': {
      const results = Array.isArray(data?.results) ? data.results : []
      const mutations: OperationBuildResult['mutations'] = []
      let order = 0

      for (const item of results) {
        if (!item?.success) continue
        const action = item.action
        const taskId = item?.data?.id
        if (!taskId || typeof taskId !== 'string') continue

        if (action === 'create') {
          mutations.push({
            order: order++,
            mutationType: 'batch_create_task',
            entityType: 'task',
            entityId: taskId,
            rollback: { kind: 'task_soft_delete', taskId },
          })
          continue
        }

        if (action === 'delete') {
          const subtaskIds = preState?.batchTaskSubtaskMap?.[taskId] ?? []
          mutations.push({
            order: order++,
            mutationType: 'batch_delete_task',
            entityType: 'task',
            entityId: taskId,
            rollback: { kind: 'task_restore', taskId, subtaskIds },
          })
          continue
        }

        if (action === 'update') {
          const snapshot = preState?.batchTaskMap?.[taskId]
          if (!snapshot) continue
          mutations.push({
            order: order++,
            mutationType: 'batch_update_task',
            entityType: 'task',
            entityId: taskId,
            rollback: { kind: 'task_restore_snapshot', taskId, snapshot: toPlainJson(snapshot) },
            before: toPlainJson(snapshot),
          })
        }
      }

      return {
        undoable: mutations.length > 0,
        metadata: { scope: 'task_batch' },
        mutations,
      }
    }

    case 'createProject': {
      const projectId =
        getFromRecord<string>(data, ['id']) ||
        getFromRecord<string>(data, ['project', 'id'])

      if (!projectId) return { undoable: false, metadata: { reason: 'missing_project_id' }, mutations: [] }

      return {
        undoable: true,
        metadata: { scope: 'project' },
        mutations: [
          {
            order: 0,
            mutationType: 'create_project',
            entityType: 'project',
            entityId: projectId,
            rollback: { kind: 'project_soft_delete', projectId },
          },
        ],
      }
    }

    case 'updateProject': {
      const projectId = typeof params.projectId === 'string' ? params.projectId : undefined
      if (!projectId || !preState?.project) {
        return { undoable: false, metadata: { reason: 'missing_project_snapshot' }, mutations: [] }
      }

      return {
        undoable: true,
        metadata: { scope: 'project' },
        mutations: [
          {
            order: 0,
            mutationType: 'update_project',
            entityType: 'project',
            entityId: projectId,
            rollback: {
              kind: 'project_restore_snapshot',
              projectId,
              snapshot: toPlainJson(preState.project),
            },
            before: toPlainJson(preState.project),
          },
        ],
      }
    }

    case 'deleteProject': {
      const projectId =
        getFromRecord<string>(data, ['_refresh', 'projectId']) ||
        (typeof params.projectId === 'string' ? params.projectId : undefined)

      if (!projectId) {
        return { undoable: false, metadata: { reason: 'missing_project_id' }, mutations: [] }
      }

      return {
        undoable: true,
        metadata: { scope: 'project' },
        mutations: [
          {
            order: 0,
            mutationType: 'delete_project',
            entityType: 'project',
            entityId: projectId,
            rollback: { kind: 'project_restore', projectId },
          },
        ],
      }
    }

    case 'manageProjectPhases': {
      const projectId = typeof params.projectId === 'string' ? params.projectId : undefined
      const phases = preState?.phases
      if (!projectId || !phases) {
        return { undoable: false, metadata: { reason: 'missing_phase_snapshot' }, mutations: [] }
      }

      return {
        undoable: true,
        metadata: { scope: 'project_phase' },
        mutations: [
          {
            order: 0,
            mutationType: 'manage_project_phases',
            entityType: 'project_phase',
            entityId: projectId,
            rollback: {
              kind: 'project_phase_restore_snapshot',
              projectId,
              phases: toPlainJson(phases),
              taskPhaseBindings: toPlainJson(preState.phaseTaskBindings ?? []),
            },
            before: toPlainJson(phases),
          },
        ],
      }
    }

    case 'applyProjectBlueprint': {
      const projectId = typeof params.projectId === 'string' ? params.projectId : undefined
      const projectStructure = preState?.projectStructure
      if (!projectId || !projectStructure) {
        return { undoable: false, metadata: { reason: 'missing_project_structure_snapshot' }, mutations: [] }
      }

      return {
        undoable: true,
        metadata: { scope: 'project_structure' },
        mutations: [
          {
            order: 0,
            mutationType: 'apply_project_blueprint',
            entityType: 'project',
            entityId: projectId,
            rollback: {
              kind: 'project_structure_restore_snapshot',
              projectId,
              snapshot: toPlainJson(projectStructure),
            },
            before: toPlainJson(projectStructure),
          },
        ],
      }
    }

    case 'createDocument': {
      const documentId = getFromRecord<string>(data, ['id'])
      if (!documentId) return { undoable: false, metadata: { reason: 'missing_document_id' }, mutations: [] }

      return {
        undoable: true,
        metadata: { scope: 'document' },
        mutations: [
          {
            order: 0,
            mutationType: 'create_document',
            entityType: 'document',
            entityId: documentId,
            rollback: { kind: 'document_soft_delete', documentId },
          },
        ],
      }
    }

    case 'deleteDocument': {
      const documentId =
        getFromRecord<string>(data, ['deletedDocumentId']) ||
        (typeof params.documentId === 'string' ? params.documentId : undefined)

      if (!documentId) {
        return { undoable: false, metadata: { reason: 'missing_document_id' }, mutations: [] }
      }

      return {
        undoable: true,
        metadata: { scope: 'document' },
        mutations: [
          {
            order: 0,
            mutationType: 'delete_document',
            entityType: 'document',
            entityId: documentId,
            rollback: { kind: 'document_restore', documentId },
          },
        ],
      }
    }

    default:
      return null
  }
}
