'use client'

import * as React from 'react'
import { format } from 'date-fns'
import { cn } from '@/lib/utils'
import { getAvatarInitials } from '@/lib/identifier'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { getActivityDescription } from '@/lib/utils/activity-utils'
import { getProjectActivities, type ProjectActivityData } from '@/app/actions/project-activity'

interface ProjectActivityTimelineProps {
    projectId: string
    className?: string
    refreshKey?: number
    /**
     * 是否紧凑模式（右侧面板使用）
     */
    compact?: boolean
}

export function ProjectActivityTimeline({ projectId, className, refreshKey, compact = true }: ProjectActivityTimelineProps) {
    const [activities, setActivities] = React.useState<ProjectActivityData[]>([])
    const [loading, setLoading] = React.useState(true)

    React.useEffect(() => {
        loadActivities()
    }, [projectId, refreshKey])

    const loadActivities = async () => {
        setLoading(true)
        const result = await getProjectActivities(projectId, { limit: compact ? 20 : 50 })
        if (result.success) {
            setActivities(result.activities)
        }
        setLoading(false)
    }

    if (loading) {
        return (
            <div className={cn('text-center text-sm text-muted-foreground py-4', className)}>
                加载中...
            </div>
        )
    }

    if (activities.length === 0) {
        return (
            <div className={cn('text-center text-sm text-muted-foreground py-4', className)}>
                暂无活动记录
            </div>
        )
    }

    return (
        <div className={cn('', className)}>
            {activities.map((activity, index) => {
                const isFirst = index === 0
                const isLast = index === activities.length - 1

                return (
                    <div key={activity.id} className="flex gap-3 relative group">
                        {/* 时间线竖条和头像 */}
                        <div className="relative flex flex-col items-center px-1">
                            <div
                                className={cn(
                                    "absolute w-px bg-border/40 left-1/2 -translate-x-1/2",
                                    isFirst ? "top-2.5" : "top-0",
                                    isLast ? "h-2.5" : "bottom-0"
                                )}
                            />
                            <Avatar className="h-5 w-5 z-10 border border-background">
                                <AvatarImage src={activity.user?.avatarUrl || undefined} />
                                <AvatarFallback className="text-[8px]">
                                    {getAvatarInitials(activity.user?.name)}
                                </AvatarFallback>
                            </Avatar>
                        </div>
                        {/* 内容 */}
                        <div className="flex-1 pb-4 text-xs min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-muted-foreground">
                                    {getActivityDescription(activity)}
                                </span>
                                <span className="text-muted-foreground/60 font-mono">
                                    {format(new Date(activity.createdAt), 'HH:mm')}
                                </span>
                            </div>
                        </div>
                    </div>
                )
            })}
        </div>
    )
}
