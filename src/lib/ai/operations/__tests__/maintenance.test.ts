import { AiOperationStatus } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => ({
  aiOperation: {
    count: vi.fn(),
    deleteMany: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

import { cleanupExpiredAiOperations } from '../maintenance'

const BASE_NOW = new Date('2026-03-08T12:00:00.000Z')
const DAY_MS = 24 * 60 * 60 * 1000

describe('operation-maintenance', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.aiOperation.count.mockResolvedValue(0)
    prismaMock.aiOperation.deleteMany.mockResolvedValue({ count: 0 })
  })

  it('supports dry-run without deleting any records', async () => {
    prismaMock.aiOperation.count
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(2)

    const result = await cleanupExpiredAiOperations({
      now: BASE_NOW,
      dryRun: true,
      appliedRetentionDays: 10,
      undoneRetentionDays: 20,
      failedRetentionDays: 30,
    })

    expect(prismaMock.aiOperation.count).toHaveBeenCalledTimes(3)
    expect(prismaMock.aiOperation.deleteMany).not.toHaveBeenCalled()
    expect(result.deleted).toEqual({
      applied: 3,
      undone: 5,
      failed: 2,
      total: 10,
    })
    expect(result.cutoffs).toEqual({
      applied: new Date(BASE_NOW.getTime() - 10 * DAY_MS),
      undone: new Date(BASE_NOW.getTime() - 20 * DAY_MS),
      failed: new Date(BASE_NOW.getTime() - 30 * DAY_MS),
    })
  })

  it('deletes only cleanup-eligible operation records', async () => {
    prismaMock.aiOperation.deleteMany
      .mockResolvedValueOnce({ count: 4 })
      .mockResolvedValueOnce({ count: 6 })
      .mockResolvedValueOnce({ count: 1 })

    const result = await cleanupExpiredAiOperations({
      now: BASE_NOW,
      dryRun: false,
      appliedRetentionDays: 7,
      undoneRetentionDays: 14,
      failedRetentionDays: 21,
    })

    const appliedCutoff = new Date(BASE_NOW.getTime() - 7 * DAY_MS)
    const undoneCutoff = new Date(BASE_NOW.getTime() - 14 * DAY_MS)
    const failedCutoff = new Date(BASE_NOW.getTime() - 21 * DAY_MS)

    expect(prismaMock.aiOperation.count).not.toHaveBeenCalled()
    expect(prismaMock.aiOperation.deleteMany).toHaveBeenNthCalledWith(1, {
      where: {
        status: AiOperationStatus.APPLIED,
        createdAt: { lt: appliedCutoff },
        OR: [
          { undoable: false },
          {
            AND: [
              { undoable: true },
              { undoWindowEndsAt: { not: null, lte: BASE_NOW } },
            ],
          },
        ],
      },
    })
    expect(prismaMock.aiOperation.deleteMany).toHaveBeenNthCalledWith(2, {
      where: {
        status: AiOperationStatus.UNDONE,
        OR: [
          { undoneAt: { not: null, lt: undoneCutoff } },
          { undoneAt: null, createdAt: { lt: undoneCutoff } },
        ],
      },
    })
    expect(prismaMock.aiOperation.deleteMany).toHaveBeenNthCalledWith(3, {
      where: {
        status: AiOperationStatus.FAILED,
        updatedAt: { lt: failedCutoff },
      },
    })
    expect(result.deleted).toEqual({
      applied: 4,
      undone: 6,
      failed: 1,
      total: 11,
    })
  })
})
