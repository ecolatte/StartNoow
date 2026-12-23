"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ContextSidebar } from "./context-sidebar"
// import { AIPanel } from "./ai-panel"  // 暂时隐藏旧的侧边栏 AI 面板
import { useUIStore } from "@/stores/ui-store"
import { ImpersonateBanner } from "@/components/admin/impersonate-banner"
import { AnnouncementBanner } from "@/components/announcements/announcement-banner"
import { MaintenanceCheck } from "@/components/common/maintenance-check"
import { markStartup, scheduleAfterFirstPaint } from "@/lib/startup-performance"

const AmbientBar = dynamic(
    () => import("@/components/ai/ambient-bar").then((module) => module.AmbientBar),
    { ssr: false }
)
const ChatPanel = dynamic(
    () => import("@/components/ai/chat-panel").then((module) => module.ChatPanel),
    { ssr: false }
)
const ArtifactOverlay = dynamic(
    () => import("@/components/chat/artifact-overlay").then((module) => module.ArtifactOverlay),
    { ssr: false }
)
const ReminderListener = dynamic(
    () => import("./reminder-listener").then((module) => module.ReminderListener),
    { ssr: false }
)

interface AppShellProps {
    children: React.ReactNode
}

export function AppShell({ children }: AppShellProps) {
    const { chatPanelOpen, chatPanelSize, setChatPanelSize } = useUIStore()
    const [isDragging, setIsDragging] = React.useState(false)
    const [globalEnhancementsReady, setGlobalEnhancementsReady] = React.useState(false)
    const containerRef = React.useRef<HTMLDivElement>(null)

    React.useEffect(() => {
        return scheduleAfterFirstPaint(() => {
            markStartup('global-enhancements:ready')
            setGlobalEnhancementsReady(true)
        }, { delayMs: 800, timeoutMs: 3500 })
    }, [])

    // 全局快捷键监听
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Cmd/Ctrl + Shift + K 切换面板
            if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'k') {
                e.preventDefault()
                useUIStore.getState().toggleChatPanel()
            }
            // 注意：移除了 ESC 键关闭面板的功能
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [])

    // 拖拽调整宽度
    const handleMouseDown = React.useCallback((e: React.MouseEvent) => {
        e.preventDefault()
        setIsDragging(true)
    }, [])

    React.useEffect(() => {
        if (!isDragging) return

        const handleMouseMove = (e: MouseEvent) => {
            if (!containerRef.current) return
            const containerRect = containerRef.current.getBoundingClientRect()
            let newWidth = containerRect.right - e.clientX

            // 磁吸效果：在默认宽度 320px 附近 (±15px) 自动吸附
            const DEFAULT_WIDTH = 320
            const SNAP_THRESHOLD = 15
            if (Math.abs(newWidth - DEFAULT_WIDTH) < SNAP_THRESHOLD) {
                newWidth = DEFAULT_WIDTH
            }

            // 限制宽度在 280px - 600px 之间
            const clampedWidth = Math.max(280, Math.min(720, newWidth))
            setChatPanelSize(clampedWidth)
        }

        const handleMouseUp = () => {
            setIsDragging(false)
        }

        document.addEventListener('mousemove', handleMouseMove)
        document.addEventListener('mouseup', handleMouseUp)

        return () => {
            document.removeEventListener('mousemove', handleMouseMove)
            document.removeEventListener('mouseup', handleMouseUp)
        }
    }, [isDragging, setChatPanelSize])

    return (
        <TooltipProvider delayDuration={0}>
            <div className="flex flex-col h-screen w-full overflow-hidden">
                {/* 维护模式检查 */}
                <MaintenanceCheck />
                {/* 系统公告横幅 */}
                <AnnouncementBanner />
                {/* 上帝视角模式横幅 */}
                <ImpersonateBanner />

                {/*
                    Linear 风格 "Inset Card" 布局
                    - 全局画布使用浅灰色背景
                    - Sidebar 融入背景（透明/浅灰）
                    - 主内容区为圆角卡片，漂浮在背景上
                    - AI 输入框在内容区底部悬浮
                    - AI 对话面板从右侧推出，内容区自然收窄
                */}
                <div className="flex flex-1 w-full overflow-hidden bg-zinc-100/80 dark:bg-zinc-900">
                    {/* 1. Context Sidebar - 融入背景 */}
                    <ContextSidebar />

                    {/* 2. 主内容区域 + AI 对话面板 */}
                    <div ref={containerRef} className="flex-1 flex min-w-0 overflow-hidden p-2 pl-0">
                        {/* 主内容区卡片 */}
                        <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden rounded-xl border border-border/50 bg-background relative">
                            {/* 页面内容区域 */}
                            <main className="flex-1 overflow-hidden">
                                {children}
                            </main>

                            {/* 底部悬浮 AI 输入框 - 在内容区内居中 */}
                            {globalEnhancementsReady && <AmbientBar />}

                            {/* Artifact 覆盖层 - 在内容区内全屏覆盖 */}
                            {globalEnhancementsReady && <ArtifactOverlay />}
                        </div>

                        {/* AI 对话面板卡片 */}
                        {chatPanelOpen && (
                            <>
                                {/* 拖拽手柄 */}
                                <div
                                    onMouseDown={handleMouseDown}
                                    className={`w-1.5 shrink-0 cursor-col-resize flex items-center justify-center group transition-colors ${(isDragging && chatPanelSize === 320) ? 'bg-blue-500/20' :
                                        isDragging ? 'bg-primary/20' :
                                            'hover:bg-primary/10'
                                        }`}
                                >
                                    <div className={`w-0.5 h-8 rounded-full transition-colors ${(isDragging && chatPanelSize === 320) ? 'bg-blue-500' :
                                        isDragging ? 'bg-primary' :
                                            'bg-transparent group-hover:bg-primary/50'
                                        }`} />
                                </div>
                                <div
                                    style={{ width: chatPanelSize }}
                                    className="shrink-0 h-full rounded-xl border border-border/50 bg-background overflow-hidden"
                                >
                                    <ChatPanel />
                                </div>
                            </>
                        )}
                    </div>

                    {/* 任务提醒监听器 */}
                    {globalEnhancementsReady && <ReminderListener />}
                </div>
            </div>
        </TooltipProvider>
    )
}
