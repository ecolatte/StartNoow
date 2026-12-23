import type { Prisma } from '@prisma/client'

export interface OperationMutationInput {
  order: number
  mutationType: string
  entityType?: string
  entityId?: string
  rollback: Prisma.InputJsonValue
  before?: Prisma.InputJsonValue
  after?: Prisma.InputJsonValue
}

export interface OperationBuildResult {
  undoable: boolean
  metadata?: Record<string, unknown>
  mutations: OperationMutationInput[]
}

export interface UndoOperationResult {
  success: boolean
  message: string
  operationId?: string
  refresh?: {
    type: 'task' | 'tasks' | 'project' | 'document' | 'mixed'
    taskId?: string
    projectId?: string
  }
  error?: string
}

export interface UndoTurnOperationsResult {
  success: boolean
  message: string
  operationIds: string[]
  undoneCount: number
  refresh?: UndoOperationResult['refresh']
  error?: string
}

export interface UndoableOperationSummary {
  rank: number
  operationId: string
  toolName: string
  createdAt: Date
  undoWindowEndsAt: Date | null
  scope?: string
  mutationCount: number
}

export interface ListUndoableOperationsResult {
  operations: UndoableOperationSummary[]
}

export interface PreviewUndoOperationResult {
  found: boolean
  message: string
  operation?: UndoableOperationSummary
}

export interface CleanupAiOperationsParams {
  now?: Date
  dryRun?: boolean
  appliedRetentionDays?: number
  undoneRetentionDays?: number
  failedRetentionDays?: number
}

export interface CleanupAiOperationsResult {
  dryRun: boolean
  now: Date
  cutoffs: {
    applied: Date
    undone: Date
    failed: Date
  }
  deleted: {
    applied: number
    undone: number
    failed: number
    total: number
  }
}

export type RollbackKind =
  | 'task_soft_delete'
  | 'task_restore'
  | 'task_restore_snapshot'
  | 'project_soft_delete'
  | 'project_restore'
  | 'project_restore_snapshot'
  | 'document_soft_delete'
  | 'document_restore'
  | 'project_phase_restore_snapshot'
  | 'project_structure_restore_snapshot'
