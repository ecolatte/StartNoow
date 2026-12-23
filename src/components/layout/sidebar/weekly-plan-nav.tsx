"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { getWeeklyPlanOverview, type WeeklyPlanOverviewItem } from "@/app/actions/weekly-plan"
import { WeeklyPlanProgressRing } from "@/components/cycles/weekly-plan-progress-ring"
import { useRealtimeEvents } from "@/hooks/use-realtime"
import { cn } from "@/lib/utils"
import { GLOBAL_ICONS } from "@/lib/icons"
import { RealtimeEventType } from "@/lib/realtime/types"

interface WeeklyPlanNavProps {
    isCollapsed: boolean
    workspaceId?: string
}

export function WeeklyPlanNav({ isCollapsed, workspaceId }: WeeklyPlanNavProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const currentView = searchParams.get('view')
    const currentId = searchParams.get('id')
    const activeShortcut = currentView === 'weekly-plan' && (currentId === 'current' || currentId === 'next')
        ? currentId
        : null
    const [currentCycle, setCurrentCycle] = React.useState<WeeklyPlanOverviewItem | null>(null)

    const isActive = (id: string) => {
        if (id === 'overview') {
            return currentView === 'weekly-plan' && !activeShortcut
        }

        return activeShortcut === id
    }

    const navButtonStyles = (active: boolean) => cn(
        "w-full flex items-center gap-2 py-2 text-sm rounded-lg transition-colors",
        isCollapsed ? "justify-center px-0" : "px-2",
        active
            ? "bg-black/6 dark:bg-white/8 text-black dark:text-foreground"
            : "text-black dark:text-foreground/80 hover:bg-black/3 dark:hover:bg-white/5 hover:text-black dark:hover:text-foreground"
    )

    const navigateTo = (id: string) => {
        router.push(`/dashboard?view=weekly-plan&id=${id}`)
    }

    const loadOverview = React.useCallback(async () => {
        if (!workspaceId) {
            setCurrentCycle(null)
            return
        }

        try {
            const overview = await getWeeklyPlanOverview(workspaceId)
            const activeCycle = overview.items.find((item) => item.id === overview.expandedCycleId) ?? null
            setCurrentCycle(activeCycle)
        } catch (error) {
            console.error('Failed to load weekly plan overview for sidebar:', error)
        }
    }, [workspaceId])

    React.useEffect(() => {
        void loadOverview()
    }, [loadOverview])

    useRealtimeEvents(
        [
            RealtimeEventType.TASK_CREATED,
            RealtimeEventType.TASK_UPDATED,
            RealtimeEventType.TASK_DELETED,
            RealtimeEventType.TASK_STATUS_CHANGED,
        ],
        (event) => {
            const payload = event.payload as { workspaceId?: string }
            if (!workspaceId || payload.workspaceId !== workspaceId) return
            void loadOverview()
        },
        { ignoreSelf: false }
    )

    const currentCycleProgress = React.useMemo(() => {
        const progress = currentCycle?.progressPercent
        return typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : null
    }, [currentCycle])

    return (
        <div className="relative">
            {/* 周计划主项 */}
            <button
                onClick={() => navigateTo('overview')}
                className={navButtonStyles(isActive('overview'))}
            >
                <div className="w-4 h-4 flex items-center justify-center shrink-0">
                    <GLOBAL_ICONS.weeklyPlan className="h-4 w-4" />
                </div>
                {!isCollapsed && <span>周计划</span>}
            </button>

            {/* 子菜单 - 带树形连线 */}
            {!isCollapsed && (
                <div className="relative">
                    {/* 本周计划 */}
                    <button
                        onClick={() => navigateTo('current')}
                        className={cn(
                            "w-full flex items-center justify-between pl-8 pr-2 py-2 text-sm rounded-lg transition-colors relative",
                            isActive('current')
                                ? "bg-black/6 dark:bg-white/8 text-black dark:text-foreground"
                                : "text-black dark:text-foreground/80 hover:bg-black/3 dark:hover:bg-white/5 hover:text-black dark:hover:text-foreground"
                        )}
                    >
                        {/* 垂直连接线 */}
                        <div className="absolute left-[15px] top-0 bottom-0 w-px bg-border" />
                        {/* 水平连接线 */}
                        <div className="absolute left-[15px] top-1/2 w-2 h-px bg-border" />
                        <span>本周计划</span>
                        {currentCycleProgress !== null ? (
                            <WeeklyPlanProgressRing
                                percent={currentCycleProgress}
                                size={17}
                                strokeWidth={2.5}
                                className="text-muted-foreground"
                            />
                        ) : null}
                    </button>

                    {/* 下周计划 */}
                    <button
                        onClick={() => navigateTo('next')}
                        className={cn(
                            "w-full flex items-center pl-8 pr-2 py-2 text-sm rounded-lg transition-colors relative",
                            isActive('next')
                                ? "bg-black/6 dark:bg-white/8 text-black dark:text-foreground"
                                : "text-black dark:text-foreground/80 hover:bg-black/3 dark:hover:bg-white/5 hover:text-black dark:hover:text-foreground"
                        )}
                    >
                        {/* 水平连接线 - 最后一个item */}
                        <div className="absolute left-[15px] top-0 w-px h-1/2 bg-border" />
                        <div className="absolute left-[15px] top-1/2 w-2 h-px bg-border" />
                        <span>下周计划</span>
                    </button>
                </div>
            )}
        </div>
    )
}
