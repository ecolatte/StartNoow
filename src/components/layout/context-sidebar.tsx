"use client"

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { PanelLeft } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useUIStore } from "@/stores/ui-store"
import { retryImport } from "@/lib/utils/retry-import"
import { markStartup, scheduleAfterFirstPaint } from "@/lib/startup-performance"

// 动态导入上下文组件（带重试机制）
const ProjectExplorer = React.lazy(() =>
    retryImport(() => import("@/components/dashboard/project-explorer")).then(m => ({ default: m.ProjectExplorer }))
)
const SettingsSidebar = React.lazy(() =>
    retryImport(() => import("@/components/layout/sidebar/settings-sidebar")).then(m => ({ default: m.SettingsSidebar }))
)

// 错误边界组件，处理动态导入失败的情况
class ErrorBoundary extends React.Component<
    { children: React.ReactNode },
    { hasError: boolean }
> {
    constructor(props: { children: React.ReactNode }) {
        super(props)
        this.state = { hasError: false }
    }

    static getDerivedStateFromError() {
        return { hasError: true }
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="flex flex-col items-center justify-center h-full p-4 text-center">
                    <p className="text-sm text-muted-foreground mb-2">加载失败</p>
                    <button
                        onClick={() => window.location.reload()}
                        className="text-xs text-primary hover:underline"
                    >
                        点击刷新重试
                    </button>
                </div>
            )
        }
        return this.props.children
    }
}

interface ContextSidebarProps {
    defaultWidth?: number
    minWidth?: number
    maxWidth?: number
}

export function ContextSidebar({
    defaultWidth = 200,
    minWidth = 48,
    maxWidth = 400,
}: ContextSidebarProps) {
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const sidebarView = searchParams.get('view')
    const { contextSidebarWidth, setContextSidebarWidth, contextSidebarOpen, toggleContextSidebar } = useUIStore()
    const [width, setWidth] = React.useState(contextSidebarWidth || defaultWidth)
    const [isResizing, setIsResizing] = React.useState(false)
    const [dashboardSidebarReady, setDashboardSidebarReady] = React.useState(false)
    const dashboardSidebarLoadedRef = React.useRef(false)
    const sidebarRef = React.useRef<HTMLDivElement>(null)
    const isDashboardRoute = pathname.startsWith('/dashboard')
    const isSettingsView = sidebarView === 'settings'

    // 同步 store 中的宽度
    React.useEffect(() => {
        if (contextSidebarWidth && contextSidebarWidth !== width) {
            setWidth(contextSidebarWidth)
        }
    }, [contextSidebarWidth, width])

    // 处理拖拽调整宽度
    const startResizing = React.useCallback((e: React.MouseEvent) => {
        e.preventDefault()
        setIsResizing(true)
    }, [])

    const stopResizing = React.useCallback(() => {
        setIsResizing(false)
        setContextSidebarWidth(width)
    }, [width, setContextSidebarWidth])

    const resize = React.useCallback((e: MouseEvent) => {
        if (isResizing && sidebarRef.current) {
            let newWidth = e.clientX

            // 磁吸逻辑：如果在默认宽度附近 (±8px)，则吸附
            if (Math.abs(newWidth - defaultWidth) < 8) {
                newWidth = defaultWidth
            }

            if (newWidth >= minWidth && newWidth <= maxWidth) {
                setWidth(newWidth)
            }
        }
    }, [isResizing, minWidth, maxWidth, defaultWidth])

    React.useEffect(() => {
        if (isResizing) {
            document.addEventListener('mousemove', resize)
            document.addEventListener('mouseup', stopResizing)
        }
        return () => {
            document.removeEventListener('mousemove', resize)
            document.removeEventListener('mouseup', stopResizing)
        }
    }, [isResizing, resize, stopResizing])

    React.useEffect(() => {
        if (!isDashboardRoute) {
            setDashboardSidebarReady(false)
            return
        }

        if (isSettingsView) {
            return
        }

        if (dashboardSidebarLoadedRef.current) {
            setDashboardSidebarReady(true)
            return
        }

        setDashboardSidebarReady(false)
        return scheduleAfterFirstPaint(() => {
            markStartup('context-sidebar:dashboard:ready')
            dashboardSidebarLoadedRef.current = true
            setDashboardSidebarReady(true)
        }, { delayMs: 900, timeoutMs: 3500 })
    }, [isDashboardRoute, isSettingsView])

    // 如果没有上下文内容，完全不显示
    if (!isDashboardRoute) {
        return null
    }

    // 如果侧边栏关闭，显示展开按钮
    if (!contextSidebarOpen) {
        return (
            <div className="flex items-start pt-2">
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={toggleContextSidebar}
                >
                    <PanelLeft className="h-4 w-4" />
                </Button>
            </div>
        )
    }

    const shouldRenderDashboardSidebar = !isSettingsView || dashboardSidebarReady

    return (
        <div
            ref={sidebarRef}
            style={{ width }}
            className={cn(
                // Linear 风格：融入灰色背景，无右边框
                "relative flex h-full flex-col bg-transparent",
                isResizing && "select-none"
            )}
        >
            {/* Content */}
            <div className="flex-1 overflow-hidden">
                {isSettingsView ? (
                    <ErrorBoundary>
                        <React.Suspense fallback={
                            <div className="flex items-center justify-center h-full">
                                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
                            </div>
                        }>
                            <SettingsSidebar isCollapsed={width < 100} />
                        </React.Suspense>
                    </ErrorBoundary>
                ) : null}
                {shouldRenderDashboardSidebar ? (
                    <div className={cn("h-full", isSettingsView && "hidden")}>
                        <ErrorBoundary>
                            <React.Suspense fallback={<ContextSidebarShell width={width} />}>
                                {dashboardSidebarReady ? (
                                    <ProjectExplorer width={width} />
                                ) : (
                                    <ContextSidebarShell width={width} />
                                )}
                            </React.Suspense>
                        </ErrorBoundary>
                    </div>
                ) : null}
            </div>

            {/* Resize Handle */}
            <div
                className={cn(
                    "absolute right-0 top-0 h-full w-1.5 cursor-col-resize z-50", // 分隔拖拽区保持 6px
                    "flex items-center justify-center group", // 居中对齐子元素
                    "transition-colors duration-150",
                    (isResizing && width === defaultWidth) ? "bg-blue-500/20" : // 吸附状态
                        isResizing ? "bg-primary/20" : // 拖拽状态
                            "hover:bg-primary/10" // 悬停状态
                )}
                onMouseDown={startResizing}
            >
                {/* 胶囊指示条 */}
                <div className={cn(
                    "w-0.5 h-8 rounded-full transition-colors",
                    (isResizing && width === defaultWidth) ? "bg-blue-500" :
                        isResizing ? "bg-primary" :
                            "bg-transparent group-hover:bg-primary/50"
                )} />
            </div>
        </div >
    )
}

function ContextSidebarShell({ width }: { width: number }) {
    const isCollapsed = width < 100

    return (
        <div className="flex h-full flex-col">
            <div className="px-3 pt-2 mb-1">
                <div className="h-10 w-full flex items-center">
                    <div className="size-5 rounded-[8px] bg-muted" />
                    {!isCollapsed && <div className="ml-2 h-4 w-24 rounded bg-muted" />}
                </div>
            </div>
            <div className="px-3 py-1 space-y-1">
                {[0, 1, 2, 3].map((item) => (
                    <div
                        key={item}
                        className="flex h-8 items-center rounded-lg px-2"
                    >
                        <div className="size-4 rounded bg-muted" />
                        {!isCollapsed && <div className="ml-2 h-3 w-16 rounded bg-muted" />}
                    </div>
                ))}
            </div>
        </div>
    )
}
