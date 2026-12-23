'use client'

import * as React from 'react'

import { usePlanningSessionStore } from '@/stores/planning-session-store'
import { PlanningWorkspaceLoading } from './planning-workspace-loading'

const PlanningWorkspace = React.lazy(() =>
    import('./planning-workspace').then((module) => ({ default: module.PlanningWorkspace }))
)

export function PlanningWorkspaceOverlay({ workspaceId }: { workspaceId: string | null }) {
    const session = usePlanningSessionStore((state) => state.session)

    if (
        !session
        || session.status === 'APPLIED'
        || session.status === 'DISCARDED'
        || session.status === 'IDLE'
        || session.status === 'PAUSED'
    ) {
        return null
    }

    return (
        <div className="absolute inset-0 z-20 bg-background">
            <React.Suspense fallback={<PlanningWorkspaceLoading />}>
                <PlanningWorkspace
                    workspaceId={workspaceId}
                    projectId={session.projectId}
                />
            </React.Suspense>
        </div>
    )
}
