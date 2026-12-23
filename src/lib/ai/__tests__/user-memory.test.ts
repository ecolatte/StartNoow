import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => ({
  userPreference: {
    upsert: vi.fn(),
    findMany: vi.fn(),
    delete: vi.fn(),
  },
  userAIProfile: {
    upsert: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

import {
  formatUserMemoriesForPrompt,
  listUserMemories,
  upsertExplicitUserMemory,
  USER_MEMORY_CATEGORIES,
  USER_MEMORY_KEYS,
} from '../user-memory'

describe('user-memory', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.userPreference.upsert.mockImplementation(async ({ create, update }: any) => ({
      id: 'pref_1',
      userId: create.userId,
      key: create.key,
      value: update.value,
      category: update.category,
      createdAt: new Date('2026-05-11T00:00:00.000Z'),
      updatedAt: new Date('2026-05-11T00:00:00.000Z'),
    }))
    prismaMock.userAIProfile.upsert.mockResolvedValue({})
  })

  it('upserts explicit user memory and syncs known profile fields', async () => {
    const memory = await upsertExplicitUserMemory({
      userId: 'user_1',
      key: USER_MEMORY_KEYS.COMMUNICATION_STYLE,
      value: 'structured',
      category: USER_MEMORY_CATEGORIES.STYLE,
      source: 'tool',
    })

    expect(memory).toMatchObject({
      key: USER_MEMORY_KEYS.COMMUNICATION_STYLE,
      value: 'structured',
      category: USER_MEMORY_CATEGORIES.STYLE,
    })
    expect(prismaMock.userPreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_key: {
            userId: 'user_1',
            key: USER_MEMORY_KEYS.COMMUNICATION_STYLE,
          },
        },
      })
    )
    expect(prismaMock.userAIProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user_1' },
        update: expect.objectContaining({
          communicationStyle: 'structured',
        }),
      })
    )
  })

  it('normalizes role key and syncs role into the structured profile', async () => {
    await upsertExplicitUserMemory({
      userId: 'user_1',
      key: 'Role',
      value: '产品经理',
      category: USER_MEMORY_CATEGORIES.FACT,
    })

    expect(prismaMock.userPreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_key: {
            userId: 'user_1',
            key: 'role',
          },
        },
      })
    )
    expect(prismaMock.userAIProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          role: '产品经理',
        }),
      })
    )
  })

  it('lists memories by category', async () => {
    prismaMock.userPreference.findMany.mockResolvedValue([
      {
        key: 'language',
        value: '中文',
        category: 'preference',
        updatedAt: new Date('2026-05-11T00:00:00.000Z'),
      },
    ])

    const memories = await listUserMemories({
      userId: 'user_1',
      category: USER_MEMORY_CATEGORIES.PREFERENCE,
    })

    expect(prismaMock.userPreference.findMany).toHaveBeenCalledWith({
      where: {
        userId: 'user_1',
        category: USER_MEMORY_CATEGORIES.PREFERENCE,
      },
      orderBy: [
        { category: 'asc' },
        { updatedAt: 'desc' },
      ],
    })
    expect(memories).toHaveLength(1)
    expect(memories[0].key).toBe('language')
  })

  it('formats explicit memories for prompt injection', () => {
    const prompt = formatUserMemoriesForPrompt([
      {
        key: 'communication_style',
        value: 'structured',
        category: 'style',
        updatedAt: new Date('2026-05-11T00:00:00.000Z'),
      },
      {
        key: 'role',
        value: '产品经理',
        category: 'fact',
        updatedAt: new Date('2026-05-11T00:00:00.000Z'),
      },
    ])

    expect(prompt).toContain('## User Profile / Long-term Memories')
    expect(prompt).toContain('### 沟通风格')
    expect(prompt).toContain('**communication_style**: structured')
    expect(prompt).toContain('**role**: 产品经理')
  })
})
