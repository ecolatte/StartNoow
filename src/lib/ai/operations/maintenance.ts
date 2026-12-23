import { AiOperationStatus, type Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { CleanupAiOperationsParams, CleanupAiOperationsResult } from './types'

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_APPLIED_RETENTION_DAYS = 14
const DEFAULT_UNDONE_RETENTION_DAYS = 30
const DEFAULT_FAILED_RETENTION_DAYS = 30

function normalizeRetentionDays(input: number | undefined, fallback: number): number {
  if (typeof input !== 'number' || Number.isNaN(input)) return fallback
  return Math.max(1, Math.trunc(input))
}

function buildCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS)
}

function getAppliedCleanupWhere(now: Date, cutoff: Date): Prisma.AiOperationWhereInput {
  return {
    status: AiOperationStatus.APPLIED,
    createdAt: { lt: cutoff },
    OR: [
      { undoable: false },
      {
        AND: [
          { undoable: true },
          { undoWindowEndsAt: { not: null, lte: now } },
        ],
      },
    ],
  }
}

function getUndoneCleanupWhere(cutoff: Date): Prisma.AiOperationWhereInput {
  return {
    status: AiOperationStatus.UNDONE,
    OR: [
      { undoneAt: { not: null, lt: cutoff } },
      { undoneAt: null, createdAt: { lt: cutoff } },
    ],
  }
}

function getFailedCleanupWhere(cutoff: Date): Prisma.AiOperationWhereInput {
  return {
    status: AiOperationStatus.FAILED,
    updatedAt: { lt: cutoff },
  }
}

export async function cleanupExpiredAiOperations(
  params: CleanupAiOperationsParams = {}
): Promise<CleanupAiOperationsResult> {
  const now = params.now ?? new Date()
  const dryRun = params.dryRun ?? false
  const appliedRetentionDays = normalizeRetentionDays(
    params.appliedRetentionDays,
    DEFAULT_APPLIED_RETENTION_DAYS
  )
  const undoneRetentionDays = normalizeRetentionDays(
    params.undoneRetentionDays,
    DEFAULT_UNDONE_RETENTION_DAYS
  )
  const failedRetentionDays = normalizeRetentionDays(
    params.failedRetentionDays,
    DEFAULT_FAILED_RETENTION_DAYS
  )

  const appliedCutoff = buildCutoff(now, appliedRetentionDays)
  const undoneCutoff = buildCutoff(now, undoneRetentionDays)
  const failedCutoff = buildCutoff(now, failedRetentionDays)

  const appliedWhere = getAppliedCleanupWhere(now, appliedCutoff)
  const undoneWhere = getUndoneCleanupWhere(undoneCutoff)
  const failedWhere = getFailedCleanupWhere(failedCutoff)

  if (dryRun) {
    const [applied, undone, failed] = await Promise.all([
      prisma.aiOperation.count({ where: appliedWhere }),
      prisma.aiOperation.count({ where: undoneWhere }),
      prisma.aiOperation.count({ where: failedWhere }),
    ])
    return {
      dryRun: true,
      now,
      cutoffs: {
        applied: appliedCutoff,
        undone: undoneCutoff,
        failed: failedCutoff,
      },
      deleted: {
        applied,
        undone,
        failed,
        total: applied + undone + failed,
      },
    }
  }

  const [applied, undone, failed] = await Promise.all([
    prisma.aiOperation.deleteMany({ where: appliedWhere }),
    prisma.aiOperation.deleteMany({ where: undoneWhere }),
    prisma.aiOperation.deleteMany({ where: failedWhere }),
  ])

  return {
    dryRun: false,
    now,
    cutoffs: {
      applied: appliedCutoff,
      undone: undoneCutoff,
      failed: failedCutoff,
    },
    deleted: {
      applied: applied.count,
      undone: undone.count,
      failed: failed.count,
      total: applied.count + undone.count + failed.count,
    },
  }
}
