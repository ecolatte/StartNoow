'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { useUIStore } from '@/stores/ui-store'
import { useSession } from 'next-auth/react'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { PlanningWorkspaceLoading } from '@/components/project/planning-workspace-loading'
import { usePlanningSessionStore } from '@/stores/planning-session-store'

interface NewProjectWorkspaceProps {
    onBack?: () => void
}

const PlanningWorkspace = React.lazy(() =>
    import('@/components/project/planning-workspace').then((module) => ({ default: module.PlanningWorkspace }))
)

export function NewProjectWorkspace({ onBack }: NewProjectWorkspaceProps) {
    const router = useRouter()
    const { data: session } = useSession()
    const setAiContext = useUIStore((state) => state.setAiContext)
    const setActiveAgent = useUIStore((state) => state.setActiveAgent)
    const workspaceId = useUIStore((state) => state.getCurrentWorkspaceId())
    const planningSession = usePlanningSessionStore((state) => state.session)

    const userId = session?.user?.id

    useOperationScope({
        workspaceId,
        surface: 'new-project',
        rootEntity: workspaceId ? {
            type: 'workspace',
            id: workspaceId,
        } : undefined,
        surfaceState: {
            mode: 'creating',
            planningSessionStatus: planningSession?.status ?? 'IDLE',
            planningSessionId: planningSession?.id,
        },
        enabled: Boolean(workspaceId),
    })

    // 设置 AI 上下文为项目创建模式，并切换到项目经理角色
    React.useEffect(() => {
        setAiContext('project', null, { mode: 'creating' })
        setActiveAgent('project') // 切换到项目经理角色
        // 确保 AI 面板打开
        useUIStore.setState({ aiPanelOpen: true })

        // 可选：设置初始引导消息
        // setPendingAiMessage('帮我规划一个新项目')
    }, [setAiContext, setActiveAgent])

    // 监听项目创建成功事件，导航到项目页面
    React.useEffect(() => {
        const handleProjectCreated = (e: CustomEvent) => {
            const { projectId } = e.detail || {}
            if (projectId) {
                // 导航到项目页面
                router.push(`/dashboard?view=project&id=${projectId}`)
            }
        }

        window.addEventListener('project-created-with-id', handleProjectCreated as EventListener)
        return () => {
            window.removeEventListener('project-created-with-id', handleProjectCreated as EventListener)
        }
    }, [router])

    const handleBack = () => {
        if (onBack) {
            onBack()
        } else {
            router.push('/dashboard')
        }
    }

    if (!userId) {
        return null
    }

    return (
        <div className="relative h-full w-full overflow-hidden bg-background">
            <React.Suspense fallback={<PlanningWorkspaceLoading compact />}>
                <PlanningWorkspace workspaceId={workspaceId} compactEmptyState />
            </React.Suspense>
            <div className="pointer-events-none absolute bottom-5 left-0 right-0 flex justify-center">
                <Button variant="ghost" onClick={handleBack} className="pointer-events-auto h-8 text-xs">
                    返回首页
                </Button>
            </div>
        </div>
    )
}
