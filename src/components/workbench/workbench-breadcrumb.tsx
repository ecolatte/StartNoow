'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { getWeeklyPlanDetail } from '@/app/actions/weekly-plan'
import { WorkspaceBreadcrumb, type BreadcrumbItem } from '@/components/workbench/workspace-breadcrumb'

interface WorkbenchBreadcrumbProps {
    view: string
    id?: string
    searchParams: URLSearchParams
    className?: string
}

// ============================================
// Workbench Breadcrumb
// ============================================

export function WorkbenchBreadcrumb({ view, id, searchParams, className }: WorkbenchBreadcrumbProps) {
    const router = useRouter()
    const [items, setItems] = React.useState<BreadcrumbItem[]>([])

    // Build breadcrumb items based on current view
    React.useEffect(() => {
        const buildBreadcrumb = async () => {
            const breadcrumb: BreadcrumbItem[] = []

            // 根据不同的 view 类型构建面包屑
            switch (view) {
                // ... (existing cases omitted for brevity where possible, but I need to include the modified one)
                case 'my-tasks':
                case 'dashboard':
                case 'task-detail':
                case 'clients':
                    break

                case 'ai-execution':
                    breadcrumb.push({ label: 'AI控制台' })
                    break

                case 'calendar':
                    breadcrumb.push({ label: '日程' })
                    break

                case 'doc':
                    break

                case 'project':
                    break

                case 'enterprise-library':
                    break

                case 'new-project':
                    breadcrumb.push({
                        label: '项目规划',
                        description: '与 AI 对话，一起规划项目结构'
                    })
                    break

                case 'projects':
                    break

                case 'notifications':
                    break

                case 'docs':
                    break

                case 'weekly-plan': {
                    const currentId = id || searchParams.get('id')
                    const cycleId = searchParams.get('cycleId')
                    const workspaceId = searchParams.get('workspaceId')
                    const baseParams = new URLSearchParams()
                    baseParams.set('view', 'weekly-plan')
                    baseParams.set('id', 'overview')
                    if (workspaceId) baseParams.set('workspaceId', workspaceId)

                    breadcrumb.push({
                        label: '周计划',
                        onClick: () => router.push(`/dashboard?${baseParams.toString()}`)
                    })

                    if (cycleId) {
                        const detail = await getWeeklyPlanDetail(cycleId)
                        if (detail) {
                            breadcrumb.push({
                                label: `${detail.cycle.startDate.getMonth() + 1}/${detail.cycle.startDate.getDate()} - ${detail.cycle.endDate.getMonth() + 1}/${detail.cycle.endDate.getDate()}`
                            })
                        }
                    } else if (currentId === 'current') {
                        breadcrumb.push({ label: '本周计划' })
                    } else if (currentId === 'next') {
                        breadcrumb.push({ label: '下周计划' })
                    }
                    break
                }

                default:
                    breadcrumb.push({ label: '首页' })
            }

            setItems(breadcrumb)
        }

        buildBreadcrumb()
    }, [view, id, searchParams, router])

    if (items.length === 0) {
        return null
    }

    return (
        <div className={cn(
            "flex h-12 items-center justify-between gap-3 border-b border-border/60 bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60 z-10 px-6",
            className
        )}>
            <WorkspaceBreadcrumb
                items={items}
                className="min-w-0 flex-1"
                rightContent={(
                    <>
                        <div id="workbench-header-actions" className="flex min-w-0 flex-1 items-center justify-end gap-3 px-2" />
                        {view === 'new-project' && (
                            <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0"
                                onClick={() => router.back()}
                                title="关闭"
                            >
                                <X className="h-4 w-4" />
                            </Button>
                        )}
                    </>
                )}
            />
        </div>
    )
}

export default WorkbenchBreadcrumb
