import { auth } from '@/auth'
import {
  deleteUserMemory,
  listUserMemories,
  upsertExplicitUserMemory,
  USER_MEMORY_CATEGORIES,
  type UserMemoryCategory,
} from '@/lib/ai/user-memory'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod/v4'

const categorySchema = z.enum([
  USER_MEMORY_CATEGORIES.STYLE,
  USER_MEMORY_CATEGORIES.PREFERENCE,
  USER_MEMORY_CATEGORIES.FACT,
  USER_MEMORY_CATEGORIES.GENERAL,
])

const upsertMemorySchema = z.object({
  key: z.string().min(1).max(120),
  value: z.string().min(1).max(2000),
  category: categorySchema.optional().default(USER_MEMORY_CATEGORIES.GENERAL),
})

const deleteMemorySchema = z.object({
  key: z.string().min(1).max(120),
})

async function requireUserId(): Promise<string | null> {
  const session = await auth()
  return session?.user?.id ?? null
}

export async function GET(request: NextRequest) {
  const userId = await requireUserId()
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  const searchParams = new URL(request.url).searchParams
  const rawCategory = searchParams.get('category')
  const category = rawCategory && rawCategory !== 'all'
    ? categorySchema.parse(rawCategory)
    : 'all'

  const memories = await listUserMemories({
    userId,
    category: category as UserMemoryCategory | 'all',
  })

  return NextResponse.json({
    success: true,
    memories: memories.map((memory) => ({
      ...memory,
      updatedAt: memory.updatedAt.toISOString(),
    })),
  })
}

export async function POST(request: NextRequest) {
  const userId = await requireUserId()
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  const parsed = upsertMemorySchema.safeParse(await request.json())
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid request body' },
      { status: 400 }
    )
  }

  const memory = await upsertExplicitUserMemory({
    userId,
    key: parsed.data.key,
    value: parsed.data.value,
    category: parsed.data.category,
    source: 'settings',
  })

  return NextResponse.json({
    success: true,
    memory: {
      ...memory,
      updatedAt: memory.updatedAt.toISOString(),
    },
  })
}

export async function DELETE(request: NextRequest) {
  const userId = await requireUserId()
  if (!userId) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  const parsed = deleteMemorySchema.safeParse(await request.json())
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid request body' },
      { status: 400 }
    )
  }

  await deleteUserMemory({
    userId,
    key: parsed.data.key,
  })

  return NextResponse.json({ success: true })
}
