'use client'

import * as React from 'react'
import { Bell, X, Check, AlertCircle, Calendar, Phone, CreditCard, Send, Clock, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toggleTaskComplete, type MyTask } from '@/app/actions/dashboard'
import { DEFAULT_TOAST_DURATION_MS } from '@/lib/toast'
import { cn } from '@/lib/utils'

// 检查间隔（毫秒）
const CHECK_INTERVAL = 60 * 1000 // 1分钟

// 本地存储 key
const SHOWN_REMINDERS_KEY = 'shown_reminders'

// 获取已显示的提醒 ID
function getShownReminders(): Set<string> {
    if (typeof window === 'undefined') return new Set()
    try {
        const stored = localStorage.getItem(SHOWN_REMINDERS_KEY)
        if (stored) {
            const data = JSON.parse(stored)
            // 清理超过24小时的记录
            const now = Date.now()
            const cleaned = Object.entries(data).filter(
                ([_, timestamp]) => now - (timestamp as number) < 24 * 60 * 60 * 1000
            )
            const cleanedObj = Object.fromEntries(cleaned)
            localStorage.setItem(SHOWN_REMINDERS_KEY, JSON.stringify(cleanedObj))
            return new Set(Object.keys(cleanedObj))
        }
    } catch {
        // ignore
    }
    return new Set()
}

// 记录已显示的提醒
function markReminderShown(taskId: string) {
    if (typeof window === 'undefined') return
    try {
        const stored = localStorage.getItem(SHOWN_REMINDERS_KEY)
        const data = stored ? JSON.parse(stored) : {}
        data[taskId] = Date.now()
        localStorage.setItem(SHOWN_REMINDERS_KEY, JSON.stringify(data))
    } catch {
        // ignore
    }
}

// 请求通知权限
async function requestNotificationPermission(): Promise<boolean> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
        return false
    }

    if (Notification.permission === 'granted') {
        return true
    }

    if (Notification.permission === 'denied') {
        return false
    }

    const permission = await Notification.requestPermission()
    return permission === 'granted'
}

// 发送桌面通知
function sendDesktopNotification(task: MyTask) {
    if (typeof window === 'undefined' || !('Notification' in window)) {
        return
    }

    if (Notification.permission !== 'granted') {
        return
    }

    const notification = new Notification('⏰ 任务提醒', {
        body: task.title,
        icon: '/favicon.ico',
        tag: task.id, // 防止重复通知
        requireInteraction: true, // 保持通知直到用户交互
    })

    notification.onclick = () => {
        window.focus()
        notification.close()
    }
}

// 发送自定义事件通知（用于应用内 toast 和系统通知）
export function sendAppNotification(type: 'info' | 'success' | 'warning' | 'error', title: string, message?: string) {
    if (typeof window === 'undefined') return
    window.dispatchEvent(new CustomEvent('ai-notification', {
        detail: { type, title, message, duration: DEFAULT_TOAST_DURATION_MS }
    }))
}

export function ReminderListener() {
    const [hasPermission, setHasPermission] = React.useState(false)
    const [activeReminders, setActiveReminders] = React.useState<MyTask[]>([])

    // 检查通知权限
    React.useEffect(() => {
        if (typeof window !== 'undefined' && 'Notification' in window) {
            setHasPermission(Notification.permission === 'granted')
        }
    }, [])

    // 检查到期任务
    const checkDueTasks = React.useCallback(async () => {
        try {
            // 动态导入避免 SSR 问题
            const { getMyTasks } = await import('@/app/actions/dashboard')
            const tasks = await getMyTasks()

            const now = new Date()
            const shownReminders = getShownReminders()

            // 找出设置了提醒且提醒时间到达的任务
            const dueTasks = tasks.filter(task => {
                if (task.status === 'DONE') return false
                // 只对设置了提醒时间的任务发送提醒
                if (!task.reminderTime) return false
                if (shownReminders.has(task.id)) return false

                const reminderTime = new Date(task.reminderTime)
                // 提醒时间 <= 当前时间（已到期或即将到期的1分钟内）
                return reminderTime.getTime() <= now.getTime() + 60 * 1000
            })

            // 为每个到期任务显示提醒
            for (const task of dueTasks) {
                markReminderShown(task.id)

                // 发送桌面通知
                if (hasPermission) {
                    sendDesktopNotification(task)
                }

                // 添加到活动提醒列表
                setActiveReminders(prev => {
                    if (prev.find(t => t.id === task.id)) return prev
                    return [...prev, task]
                })

                // 发送应用内通知
                sendAppNotification('warning', '⏰ 任务提醒', task.title)
            }
        } catch (error) {
            console.error('Check due tasks error:', error)
        }
    }, [hasPermission])

    // 定时检查
    React.useEffect(() => {
        // 初始检查
        checkDueTasks()

        // 设置定时器
        const interval = setInterval(checkDueTasks, CHECK_INTERVAL)

        return () => clearInterval(interval)
    }, [checkDueTasks])

    // 监听新任务创建事件
    React.useEffect(() => {
        const handleRefresh = () => {
            setTimeout(checkDueTasks, 1000)
        }

        window.addEventListener('ai-refresh-tasks', handleRefresh)
        return () => window.removeEventListener('ai-refresh-tasks', handleRefresh)
    }, [checkDueTasks])

    // 处理完成任务
    const handleComplete = async (taskId: string) => {
        await toggleTaskComplete(taskId)
        setActiveReminders(prev => prev.filter(t => t.id !== taskId))
        // 完成任务时不发送通知，仅在任务开始时发送
    }

    // 处理关闭提醒
    const handleDismiss = (taskId: string) => {
        setActiveReminders(prev => prev.filter(t => t.id !== taskId))
    }

    // 渲染浮动提醒
    if (activeReminders.length === 0) return null

    // 根据任务内容选择图标
    const getTaskIcon = (title: string) => {
        const lowerTitle = title.toLowerCase()

        // 会议相关
        if (lowerTitle.includes('会议') || lowerTitle.includes('meeting') || lowerTitle.includes('约')) {
            return <Calendar className="h-6 w-6 text-orange-500" strokeWidth={1.5} />
        }
        // 付款/财务相关
        if (lowerTitle.includes('付款') || lowerTitle.includes('打款') || lowerTitle.includes('转账') ||
            lowerTitle.includes('收款') || lowerTitle.includes('结算') || lowerTitle.includes('发票')) {
            return <CreditCard className="h-6 w-6 text-orange-500" strokeWidth={1.5} />
        }
        // 电话/联系相关
        if (lowerTitle.includes('电话') || lowerTitle.includes('联系') || lowerTitle.includes('沟通') ||
            lowerTitle.includes('call') || lowerTitle.includes('客户')) {
            return <Phone className="h-6 w-6 text-orange-500" strokeWidth={1.5} />
        }
        // 发送/提交相关
        if (lowerTitle.includes('发送') || lowerTitle.includes('提交') || lowerTitle.includes('邮件') ||
            lowerTitle.includes('email') || lowerTitle.includes('回复')) {
            return <Send className="h-6 w-6 text-orange-500" strokeWidth={1.5} />
        }
        // 文档相关
        if (lowerTitle.includes('文档') || lowerTitle.includes('报告') || lowerTitle.includes('合同') ||
            lowerTitle.includes('方案') || lowerTitle.includes('计划')) {
            return <FileText className="h-6 w-6 text-orange-500" strokeWidth={1.5} />
        }
        // 时间相关/提醒类
        if (lowerTitle.includes('提醒') || lowerTitle.includes('截止') || lowerTitle.includes('deadline')) {
            return <Clock className="h-6 w-6 text-orange-500" strokeWidth={1.5} />
        }
        // 默认使用 Bell 图标
        return <Bell className="h-6 w-6 text-orange-500" strokeWidth={1.5} />
    }

    return (
        <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
            {activeReminders.map(task => (
                <div
                    key={task.id}
                    className={cn(
                        "bg-background border border-orange-200 dark:border-orange-800 rounded-xl shadow-lg px-4 py-3",
                        "animate-in slide-in-from-top-5 duration-300"
                    )}
                >
                    <div className="flex items-center gap-3">
                        {/* 左侧大图标 */}
                        <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center">
                            {getTaskIcon(task.title)}
                        </div>

                        {/* 内容区域 */}
                        <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm">任务提醒</p>
                            <p className="text-sm text-muted-foreground truncate">{task.title}</p>
                        </div>

                        {/* 操作按钮 */}
                        <div className="flex items-center gap-0.5">
                            <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 hover:bg-green-50 dark:hover:bg-green-900/20"
                                onClick={() => handleComplete(task.id)}
                                title="标记完成"
                            >
                                <Check className="h-4 w-4 text-green-600" />
                            </Button>
                            <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 hover:bg-muted"
                                onClick={() => handleDismiss(task.id)}
                                title="关闭"
                            >
                                <X className="h-4 w-4 text-muted-foreground" />
                            </Button>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    )
}

// 通知权限请求按钮组件
export function NotificationPermissionButton() {
    const [permission, setPermission] = React.useState<NotificationPermission | 'unsupported'>('default')
    const [loading, setLoading] = React.useState(false)

    React.useEffect(() => {
        if (typeof window !== 'undefined' && 'Notification' in window) {
            setPermission(Notification.permission)
        } else {
            setPermission('unsupported')
        }
    }, [])

    const handleRequest = async () => {
        setLoading(true)
        try {
            const granted = await requestNotificationPermission()
            setPermission(granted ? 'granted' : 'denied')
            if (granted) {
                sendAppNotification('success', '桌面通知已启用', '')
            } else {
                sendAppNotification('error', '通知权限被拒绝', '')
            }
        } finally {
            setLoading(false)
        }
    }

    if (permission === 'unsupported') {
        return (
            <div className="text-sm text-muted-foreground">
                您的浏览器不支持桌面通知
            </div>
        )
    }

    if (permission === 'granted') {
        return (
            <div className="flex items-center gap-2 text-sm text-green-600">
                <Bell className="h-4 w-4" />
                桌面通知已启用
            </div>
        )
    }

    if (permission === 'denied') {
        return (
            <div className="text-sm text-muted-foreground">
                通知权限已被禁用，请在浏览器设置中开启
            </div>
        )
    }

    return (
        <Button
            variant="outline"
            size="sm"
            onClick={handleRequest}
            disabled={loading}
        >
            <Bell className="h-4 w-4 mr-2" />
            {loading ? '请求中...' : '启用桌面通知'}
        </Button>
    )
}
