import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
    assertWorkspaceAdminMembership,
    assertWorkspaceMembership,
} from '../runtime-route-helpers'

const prismaMock = vi.hoisted(() => ({
    workspaceMember: {
        findUnique: vi.fn(),
    },
}))

vi.mock('@/auth', () => ({
    auth: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

describe('runtime route helpers', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('allows any workspace member for read membership checks', async () => {
        prismaMock.workspaceMember.findUnique.mockResolvedValue({
            role: 'MEMBER',
        })

        await expect(assertWorkspaceMembership('user_1', 'workspace_1')).resolves.toBeUndefined()
    })

    it('allows workspace owners and admins to manage workspace resources', async () => {
        prismaMock.workspaceMember.findUnique.mockResolvedValueOnce({
            role: 'OWNER',
        })
        await expect(assertWorkspaceAdminMembership('user_1', 'workspace_1')).resolves.toBeUndefined()

        prismaMock.workspaceMember.findUnique.mockResolvedValueOnce({
            role: 'ADMIN',
        })
        await expect(assertWorkspaceAdminMembership('user_2', 'workspace_1')).resolves.toBeUndefined()
    })

    it('rejects regular members for workspace admin checks', async () => {
        prismaMock.workspaceMember.findUnique.mockResolvedValue({
            role: 'MEMBER',
        })

        await expect(assertWorkspaceAdminMembership('user_1', 'workspace_1'))
            .rejects.toThrow('只有工作区所有者或管理员可以管理 Skill')
    })

    it('rejects users outside the workspace for workspace admin checks', async () => {
        prismaMock.workspaceMember.findUnique.mockResolvedValue(null)

        await expect(assertWorkspaceAdminMembership('user_1', 'workspace_1'))
            .rejects.toThrow('无权访问该工作区')
    })
})
