import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    jsonResponse: vi.fn(),
    parseJsonBody: vi.fn(),
    requireSessionUserId: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
}))

const registryMocks = vi.hoisted(() => ({
    BuiltInSkillBackfillRequestSchema: { name: 'BuiltInSkillBackfillRequestSchema' },
    BuiltInSkillBackfillResponseSchema: { name: 'BuiltInSkillBackfillResponseSchema' },
    backfillBuiltInSkillPackages: vi.fn(),
}))

const prismaMock = vi.hoisted(() => ({
    user: {
        findUnique: vi.fn(),
    },
}))

vi.mock('@/lib/ai/runtime', () => ({
    jsonResponse: runtimeMocks.jsonResponse,
    parseJsonBody: runtimeMocks.parseJsonBody,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
    RuntimeRouteError: class RuntimeRouteError extends Error {
        status: number
        details?: unknown

        constructor(status: number, message: string, details?: unknown) {
            super(message)
            this.status = status
            this.details = details
        }
    },
}))

vi.mock('@/lib/ai/skills/registry', () => ({
    BuiltInSkillBackfillRequestSchema: registryMocks.BuiltInSkillBackfillRequestSchema,
    BuiltInSkillBackfillResponseSchema: registryMocks.BuiltInSkillBackfillResponseSchema,
    backfillBuiltInSkillPackages: registryMocks.backfillBuiltInSkillPackages,
}))

vi.mock('@/lib/prisma', () => ({
    prisma: prismaMock,
}))

import { POST } from '../route'

describe('backfill built-in skills route', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseJsonBody.mockResolvedValue({
            skillIds: ['doc-assistant'],
            publish: true,
        })
        runtimeMocks.jsonResponse.mockImplementation((_schema, response) => ({ response }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
        registryMocks.backfillBuiltInSkillPackages.mockResolvedValue({
            imported: 1,
            skipped: 0,
            items: [],
        })
    })

    it('backfills built-in skills for a super admin', async () => {
        prismaMock.user.findUnique.mockResolvedValue({ systemRole: 'SUPER_ADMIN' })
        const request = new Request('http://localhost/api/ai/skills/backfill-built-ins', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
            where: { id: 'user_1' },
            select: { systemRole: true },
        })
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(
            request,
            registryMocks.BuiltInSkillBackfillRequestSchema
        )
        expect(registryMocks.backfillBuiltInSkillPackages).toHaveBeenCalledWith({
            skillIds: ['doc-assistant'],
            publish: true,
        })
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            registryMocks.BuiltInSkillBackfillResponseSchema,
            {
                imported: 1,
                skipped: 0,
                items: [],
            }
        )
        expect(runtimeMocks.jsonResponse).toHaveReturnedWith({
            response: {
                imported: 1,
                skipped: 0,
                items: [],
            },
        })
    })

    it('does not backfill built-in skills for a non-admin session user', async () => {
        prismaMock.user.findUnique.mockResolvedValue({ systemRole: 'USER' })
        const request = new Request('http://localhost/api/ai/skills/backfill-built-ins', {
            method: 'POST',
            body: '{}',
        })

        await POST(request)

        expect(runtimeMocks.parseJsonBody).not.toHaveBeenCalled()
        expect(registryMocks.backfillBuiltInSkillPackages).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: '只有超级管理员可以回填内置 Skill',
            }),
            '[AI Skills] backfill built-in skills failed'
        )
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveReturnedWith(expect.objectContaining({
            label: '[AI Skills] backfill built-in skills failed',
        }))
    })
})
