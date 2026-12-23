import { NextRequest, NextResponse } from 'next/server'
import { getFilteredTasksForUser } from '@/app/actions/dashboard'
import { getWorkspaceBootstrapForUser } from '@/lib/bootstrap/workspace-bootstrap'
import { getCurrentDbUser, STALE_SESSION_MESSAGE } from '@/lib/current-user'

export const dynamic = 'force-dynamic'

const VALID_TASK_TABS = new Set(['assigned', 'inbox', 'all'])

function resolveTaskTab(value: string | null): 'assigned' | 'inbox' | 'all' {
    return VALID_TASK_TABS.has(value ?? '') ? value as 'assigned' | 'inbox' | 'all' : 'assigned'
}

export async function GET(request: NextRequest) {
    try {
        const currentUser = await getCurrentDbUser()
        if (!currentUser) {
            return NextResponse.json(
                { error: STALE_SESSION_MESSAGE },
                { status: 401 }
            )
        }

        const taskTab = resolveTaskTab(request.nextUrl.searchParams.get('taskTab'))
        const workspace = await getWorkspaceBootstrapForUser(currentUser.id)
        let initialTasks = null

        if (workspace.workspaceId) {
            try {
                initialTasks = await getFilteredTasksForUser(currentUser.id, undefined, workspace.workspaceId, taskTab, {
                    includeWeeklyPlans: false,
                    preauthorizedWorkspaceIds: [workspace.workspaceId],
                })
            } catch (error) {
                console.error('Failed to bootstrap initial tasks:', error)
            }
        }

        return NextResponse.json({
            ...workspace,
            initialTasks: workspace.workspaceId
                ? {
                    userId: currentUser.id,
                    workspaceId: workspace.workspaceId,
                    tab: taskTab,
                    tasks: initialTasks ?? [],
                    fetchedAt: new Date().toISOString(),
                }
                : null,
        })
    } catch (error) {
        console.error('Failed to bootstrap app:', error)
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        )
    }
}
