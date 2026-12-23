import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'

export const STALE_SESSION_MESSAGE = '登录状态已失效，请退出后重新登录'

type SessionIdentity = {
    id?: string | null
    email?: string | null
    phone?: string | null
}

export type CurrentDbUser = {
    id: string
    email: string
    phone: string | null
    name: string | null
    recoveredFromStaleSession: boolean
}

async function findDbUserBySessionIdentity(identity: SessionIdentity): Promise<CurrentDbUser | null> {
    if (!identity.id && !identity.email && !identity.phone) {
        return null
    }

    let user = identity.id
        ? await prisma.user.findUnique({
              where: { id: identity.id },
              select: {
                  id: true,
                  email: true,
                  phone: true,
                  name: true,
              },
          })
        : null

    if (!user && identity.email) {
        user = await prisma.user.findUnique({
            where: { email: identity.email },
            select: {
                id: true,
                email: true,
                phone: true,
                name: true,
            },
        })
    }

    if (!user && identity.phone) {
        user = await prisma.user.findUnique({
            where: { phone: identity.phone },
            select: {
                id: true,
                email: true,
                phone: true,
                name: true,
            },
        })
    }

    if (!user) {
        return null
    }

    return {
        ...user,
        recoveredFromStaleSession: Boolean(identity.id && identity.id !== user.id),
    }
}

export async function getCurrentDbUser(): Promise<CurrentDbUser | null> {
    const session = await auth()

    if (!session?.user) {
        return null
    }

    return findDbUserBySessionIdentity({
        id: session.user.id,
        email: session.user.email,
        phone: session.user.phone,
    })
}
