import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const revalidatePathMock = vi.hoisted(() => vi.fn())

const prismaMock = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  userAIProfile: {
    findUnique: vi.fn(),
  },
}))

vi.mock('@/auth', () => ({
  auth: authMock,
}))

vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}))

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

vi.mock('@/lib/permissions/permission', () => ({
  checkWorkspacePermission: vi.fn(),
}))

vi.mock('@/lib/workspace-invitations', () => ({
  excludeInvitationsForExistingMembers: vi.fn(),
  selectLatestInvitationPerTarget: vi.fn(),
}))

vi.mock('@/lib/current-user', () => ({
  getCurrentDbUser: vi.fn(),
}))

import { updateProfile } from '../settings'

describe('updateProfile', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    authMock.mockResolvedValue({
      user: { id: 'user_1' },
    })

    prismaMock.user.findUnique.mockResolvedValue({ name: 'Alan' })
    prismaMock.user.update.mockResolvedValue(undefined)
  })

  it('collapses an accidental self-append before saving', async () => {
    const result = await updateProfile('AlanAlan')

    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      data: { name: 'Alan' },
    })
    expect(revalidatePathMock).toHaveBeenCalledWith('/settings')
    expect(revalidatePathMock).toHaveBeenCalledWith('/dashboard')
    expect(result).toEqual({
      success: true,
      message: '个人信息已更新',
      name: 'Alan',
    })
  })

  it('keeps a genuinely new name unchanged', async () => {
    const result = await updateProfile('Mia')

    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: 'user_1' },
      data: { name: 'Mia' },
    })
    expect(result).toEqual({
      success: true,
      message: '个人信息已更新',
      name: 'Mia',
    })
  })
})
