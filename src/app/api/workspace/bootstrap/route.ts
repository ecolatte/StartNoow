import { NextResponse } from 'next/server'
import { getCurrentDbUser, STALE_SESSION_MESSAGE } from '@/lib/current-user'
import { getWorkspaceBootstrapForUser } from '@/lib/bootstrap/workspace-bootstrap'

export const dynamic = 'force-dynamic'

export async function GET() {
    try {
        const currentUser = await getCurrentDbUser()
        if (!currentUser) {
            return NextResponse.json(
                { error: STALE_SESSION_MESSAGE },
                { status: 401 }
            )
        }

        return NextResponse.json(await getWorkspaceBootstrapForUser(currentUser.id))
    } catch (error) {
        console.error('Failed to bootstrap workspace:', error)
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        )
    }
}
