import { createHash } from 'crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod/v4'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { RuntimeRouteError } from './runtime-errors'
import type { LocalAccessTokenClaims } from './types'

const NON_EXPIRING_TOKEN_FALLBACK = new Date('2999-12-31T00:00:00.000Z')

export const LOCAL_ACCESS_TOKEN_SCOPES = {
    PENDING_READ: 'runtime.pending.read',
    ATTEMPT_READ: 'runtime.attempt.read',
    ATTEMPT_PICKUP: 'runtime.attempt.pickup',
    ATTEMPT_WRITE: 'runtime.attempt.write',
} as const

export type AttemptRouteParams = {
    runId: string
    attemptId: string
}

export type AttemptRouteContext = {
    params: AttemptRouteParams
}

export async function requireSessionUserId(): Promise<string> {
    const session = await auth()
    if (!session?.user?.id) {
        throw new RuntimeRouteError(401, '请先登录')
    }

    return session.user.id
}

export async function assertWorkspaceMembership(userId: string, workspaceId: string): Promise<void> {
    const membership = await prisma.workspaceMember.findUnique({
        where: {
            userId_workspaceId: {
                userId,
                workspaceId,
            },
        },
    })

    if (!membership) {
        throw new RuntimeRouteError(403, '无权访问该工作区')
    }
}

export async function assertWorkspaceAdminMembership(userId: string, workspaceId: string): Promise<void> {
    const membership = await prisma.workspaceMember.findUnique({
        where: {
            userId_workspaceId: {
                userId,
                workspaceId,
            },
        },
        select: {
            role: true,
        },
    })

    if (!membership) {
        throw new RuntimeRouteError(403, '无权访问该工作区')
    }

    if (membership.role !== 'OWNER' && membership.role !== 'ADMIN') {
        throw new RuntimeRouteError(403, '只有工作区所有者或管理员可以管理 Skill')
    }
}

export async function parseJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
    let body: unknown

    try {
        body = await request.json()
    } catch {
        throw new RuntimeRouteError(400, '请求体必须是有效的 JSON')
    }

    const parsed = schema.safeParse(body)
    if (!parsed.success) {
        throw new RuntimeRouteError(
            400,
            '请求参数不合法',
            parsed.error.issues.map(issue => ({
                path: issue.path.join('.'),
                message: issue.message,
            }))
        )
    }

    return parsed.data
}

export function parseSearchParams<T>(request: Request, schema: z.ZodType<T>): T {
    const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams.entries()))

    if (!parsed.success) {
        throw new RuntimeRouteError(
            400,
            '查询参数不合法',
            parsed.error.issues.map(issue => ({
                path: issue.path.join('.'),
                message: issue.message,
            }))
        )
    }

    return parsed.data
}

export function jsonResponse<T>(schema: z.ZodType<T>, payload: T, status = 200): NextResponse {
    return NextResponse.json(schema.parse(payload), { status })
}

function isMissingRuntimeInfrastructureError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error ?? '')
    return (
        /local[_ ]access[_ ]tokens|localAccessToken|local[_ ]runtime[_ ]workers|localRuntimeWorker/i.test(message)
        && /(does not exist|不存在|invalid\s+`prisma\.(localAccessToken|localRuntimeWorker))/i.test(message)
    ) || /column .*?(policyRevision|pausedAt|drainedAt).* does not exist/i.test(message)
}

export function runtimeRouteErrorResponse(error: unknown, logPrefix: string): NextResponse {
    if (error instanceof RuntimeRouteError) {
        return NextResponse.json(
            {
                error: error.message,
                details: error.details,
            },
            { status: error.status }
        )
    }

    if (isMissingRuntimeInfrastructureError(error)) {
        console.error(logPrefix, error)
        return NextResponse.json(
            {
                error: '本地执行功能还没有完成初始化，请先完成系统更新后再试。',
            },
            { status: 503 }
        )
    }

    console.error(logPrefix, error)
    return NextResponse.json(
        { error: '服务器内部错误' },
        { status: 500 }
    )
}

export function hashLocalAccessToken(token: string): string {
    return createHash('sha256').update(token).digest('hex')
}

export async function requireLocalAccessTokenClaims(
    request: Request,
    requiredScope?: string
): Promise<LocalAccessTokenClaims> {
    const authorizationHeader = request.headers.get('authorization')
    if (!authorizationHeader?.startsWith('Bearer ')) {
        throw new RuntimeRouteError(401, '缺少本地访问令牌')
    }

    const rawToken = authorizationHeader.slice('Bearer '.length).trim()
    if (!rawToken) {
        throw new RuntimeRouteError(401, '本地访问令牌不能为空')
    }

    const localAccessToken = await prisma.localAccessToken.findFirst({
        where: {
            tokenHash: hashLocalAccessToken(rawToken),
            status: 'ACTIVE',
            revokedAt: null,
        },
    })

    if (!localAccessToken) {
        throw new RuntimeRouteError(401, '本地访问令牌无效')
    }

    const now = new Date()
    if (localAccessToken.expiresAt && localAccessToken.expiresAt <= now) {
        throw new RuntimeRouteError(401, '本地访问令牌已过期')
    }

    if (
        requiredScope &&
        localAccessToken.scopes.length > 0 &&
        !localAccessToken.scopes.includes(requiredScope) &&
        !localAccessToken.scopes.includes('*')
    ) {
        throw new RuntimeRouteError(403, '本地访问令牌缺少所需权限')
    }

    await prisma.localAccessToken.update({
        where: { id: localAccessToken.id },
        data: { lastUsedAt: now },
    })

    return {
        tokenId: localAccessToken.id,
        workspaceId: localAccessToken.workspaceId,
        userId: localAccessToken.createdById ?? 'runtime-local-token',
        employeeId: localAccessToken.employeeId,
        scopes: localAccessToken.scopes,
        expiresAt: localAccessToken.expiresAt ?? NON_EXPIRING_TOKEN_FALLBACK,
    }
}
