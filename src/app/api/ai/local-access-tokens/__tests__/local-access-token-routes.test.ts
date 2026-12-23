import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeMocks = vi.hoisted(() => ({
    LocalAccessTokenListResponseSchema: { name: 'LocalAccessTokenListResponseSchema' },
    LocalAccessTokenIssueRequestSchema: { name: 'LocalAccessTokenIssueRequestSchema' },
    LocalAccessTokenIssueResponseSchema: { name: 'LocalAccessTokenIssueResponseSchema' },
    LocalAccessTokenRevokeResponseSchema: { name: 'LocalAccessTokenRevokeResponseSchema' },
    requireSessionUserId: vi.fn(),
    parseJsonBody: vi.fn(),
    assertWorkspaceMembership: vi.fn(),
    listLocalAccessTokens: vi.fn(),
    issueLocalAccessToken: vi.fn(),
    revokeLocalAccessToken: vi.fn(),
    jsonResponse: vi.fn(),
    runtimeRouteErrorResponse: vi.fn(),
    RuntimeRouteError: class RuntimeRouteError extends Error {
        status: number

        constructor(status: number, message: string) {
            super(message)
            this.status = status
        }
    },
}))

const prismaMocks = vi.hoisted(() => ({
    prisma: {
        localAccessToken: {
            findUnique: vi.fn(),
        },
    },
}))

vi.mock('@/lib/ai/runtime', () => ({
    LocalAccessTokenListResponseSchema: runtimeMocks.LocalAccessTokenListResponseSchema,
    LocalAccessTokenIssueRequestSchema: runtimeMocks.LocalAccessTokenIssueRequestSchema,
    LocalAccessTokenIssueResponseSchema: runtimeMocks.LocalAccessTokenIssueResponseSchema,
    LocalAccessTokenRevokeResponseSchema: runtimeMocks.LocalAccessTokenRevokeResponseSchema,
    requireSessionUserId: runtimeMocks.requireSessionUserId,
    parseJsonBody: runtimeMocks.parseJsonBody,
    assertWorkspaceMembership: runtimeMocks.assertWorkspaceMembership,
    listLocalAccessTokens: runtimeMocks.listLocalAccessTokens,
    issueLocalAccessToken: runtimeMocks.issueLocalAccessToken,
    revokeLocalAccessToken: runtimeMocks.revokeLocalAccessToken,
    jsonResponse: runtimeMocks.jsonResponse,
    runtimeRouteErrorResponse: runtimeMocks.runtimeRouteErrorResponse,
    RuntimeRouteError: runtimeMocks.RuntimeRouteError,
}))

vi.mock('@/lib/prisma', () => prismaMocks)

import { GET, POST } from '../route'
import { DELETE } from '../[tokenId]/route'

const payload = {
    workspaceId: 'workspace_1',
    label: 'Alan MacBook',
    scopes: ['runtime.pending.read'],
}

describe('local access token api routes', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeMocks.requireSessionUserId.mockResolvedValue('user_1')
        runtimeMocks.parseJsonBody.mockResolvedValue(payload)
        runtimeMocks.jsonResponse.mockImplementation((_schema, response, status) => ({ response, status }))
        runtimeMocks.runtimeRouteErrorResponse.mockImplementation((error, label) => ({ error, label }))
    })

    it('issues a local access token with session membership checks', async () => {
        const responsePayload = {
            tokenId: 'token_1',
        }
        runtimeMocks.issueLocalAccessToken.mockResolvedValue(responsePayload)

        const request = new Request('http://localhost/api/ai/local-access-tokens', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.parseJsonBody).toHaveBeenCalledWith(
            request,
            runtimeMocks.LocalAccessTokenIssueRequestSchema
        )
        expect(runtimeMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', payload.workspaceId)
        expect(runtimeMocks.issueLocalAccessToken).toHaveBeenCalledWith('user_1', payload)
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.LocalAccessTokenIssueResponseSchema,
            responsePayload,
            201
        )
        expect(result).toEqual({
            response: responsePayload,
            status: 201,
        })
    })

    it('lists local access tokens for the requested workspace', async () => {
        const responsePayload = {
            items: [
                {
                    tokenId: 'token_1',
                    workspaceId: 'workspace_1',
                    status: 'ACTIVE',
                    scopes: ['runtime.pending.read'],
                    createdAt: '2026-04-21T00:00:00.000Z',
                },
            ],
        }
        runtimeMocks.listLocalAccessTokens.mockResolvedValue(responsePayload)

        const request = new Request('http://localhost/api/ai/local-access-tokens?workspaceId=workspace_1')
        const result = await GET(request)

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(runtimeMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(runtimeMocks.listLocalAccessTokens).toHaveBeenCalledWith('workspace_1')
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.LocalAccessTokenListResponseSchema,
            responsePayload
        )
        expect(result).toEqual({
            response: responsePayload,
            status: undefined,
        })
    })

    it('maps list failures through runtime route error response', async () => {
        const request = new Request('http://localhost/api/ai/local-access-tokens')
        const result = await GET(request)

        expect(runtimeMocks.listLocalAccessTokens).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledTimes(1)

        const [error, label] = runtimeMocks.runtimeRouteErrorResponse.mock.calls[0]
        expect(label).toBe('[AI Runtime] list local access tokens failed')
        expect(error).toBeInstanceOf(runtimeMocks.RuntimeRouteError)
        expect(error.status).toBe(400)
        expect(error.message).toBe('缺少团队 ID')
        expect(result).toEqual({
            error,
            label: '[AI Runtime] list local access tokens failed',
        })
    })

    it('maps issue failures through runtime route error response', async () => {
        const error = new Error('issue failed')
        runtimeMocks.parseJsonBody.mockRejectedValue(error)
        const request = new Request('http://localhost/api/ai/local-access-tokens', {
            method: 'POST',
            body: '{}',
        })

        const result = await POST(request)

        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledWith(
            error,
            '[AI Runtime] issue local access token failed'
        )
        expect(result).toEqual({
            error,
            label: '[AI Runtime] issue local access token failed',
        })
    })

    it('revokes a local access token after loading token workspace', async () => {
        const responsePayload = {
            tokenId: 'token_1',
            status: 'REVOKED',
        }
        prismaMocks.prisma.localAccessToken.findUnique.mockResolvedValue({
            id: 'token_1',
            workspaceId: 'workspace_1',
        })
        runtimeMocks.revokeLocalAccessToken.mockResolvedValue(responsePayload)

        const result = await DELETE(
            new Request('http://localhost/api/ai/local-access-tokens/token_1', { method: 'DELETE' }),
            { params: { tokenId: 'token_1' } }
        )

        expect(runtimeMocks.requireSessionUserId).toHaveBeenCalledTimes(1)
        expect(prismaMocks.prisma.localAccessToken.findUnique).toHaveBeenCalledWith({
            where: { id: 'token_1' },
            select: {
                id: true,
                workspaceId: true,
            },
        })
        expect(runtimeMocks.assertWorkspaceMembership).toHaveBeenCalledWith('user_1', 'workspace_1')
        expect(runtimeMocks.revokeLocalAccessToken).toHaveBeenCalledWith('token_1')
        expect(runtimeMocks.jsonResponse).toHaveBeenCalledWith(
            runtimeMocks.LocalAccessTokenRevokeResponseSchema,
            responsePayload
        )
        expect(result).toEqual({
            response: responsePayload,
            status: undefined,
        })
    })

    it('returns a runtime route error when revoking an unknown token', async () => {
        prismaMocks.prisma.localAccessToken.findUnique.mockResolvedValue(null)

        const result = await DELETE(
            new Request('http://localhost/api/ai/local-access-tokens/missing', { method: 'DELETE' }),
            { params: { tokenId: 'missing' } }
        )

        expect(runtimeMocks.revokeLocalAccessToken).not.toHaveBeenCalled()
        expect(runtimeMocks.runtimeRouteErrorResponse).toHaveBeenCalledTimes(1)

        const [error, label] = runtimeMocks.runtimeRouteErrorResponse.mock.calls[0]
        expect(label).toBe('[AI Runtime] revoke local access token failed')
        expect(error).toBeInstanceOf(runtimeMocks.RuntimeRouteError)
        expect(error.status).toBe(404)
        expect(error.message).toBe('未找到对应的本地访问令牌')
        expect(result).toEqual({
            error,
            label: '[AI Runtime] revoke local access token failed',
        })
    })
})
