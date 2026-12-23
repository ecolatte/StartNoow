'use client'

import * as React from 'react'
import { getDailyBriefingData, type DailyBriefingData } from '@/app/actions/briefing'
import { generateBriefingPrompt } from '@/lib/utils/briefing-utils'

// 定义事件类型
declare global {
    interface WindowEventMap {
        'ai-daily-briefing': CustomEvent<{ prompt: string; data: DailyBriefingData }>
    }
}

/**
 * 每日早报触发器组件
 * 
 * 在 Dashboard 加载时检查是否需要发送早报问候
 * 通过自定义事件通知 AI Panel 发送隐式消息
 */
export function GreetingSection() {
    const [hasTriggered, setHasTriggered] = React.useState(false)

    React.useEffect(() => {
        // 检查是否已经打过招呼（使用 sessionStorage，关闭标签页后重置）
        const hasGreeted = sessionStorage.getItem('ai-has-greeted')
        
        if (hasGreeted || hasTriggered) {
            return
        }

        // 标记已触发，防止重复
        setHasTriggered(true)

        // 异步获取早报数据
        const fetchBriefing = async () => {
            try {
                const data = await getDailyBriefingData()
                
                if (!data) {
                    console.log('[GreetingSection] No briefing data available')
                    return
                }

                // 判断是否有"重要变化"需要提醒
                const hasImportantChanges = 
                    data.overdueTaskCount > 0 ||      // 有逾期任务
                    data.todayTaskCount > 0 ||        // 有今日待办
                    data.activeProjectCount > 0       // 有活跃项目

                // 如果没有重要变化，只在首次登录时问候
                const lastGreetDate = localStorage.getItem('ai-last-greet-date')
                const today = new Date().toDateString()
                const isFirstLoginToday = lastGreetDate !== today

                if (!hasImportantChanges && !isFirstLoginToday) {
                    console.log('[GreetingSection] No important changes, skipping greeting')
                    sessionStorage.setItem('ai-has-greeted', 'true')
                    return
                }

                // 生成早报提示词
                const prompt = generateBriefingPrompt(data)

                console.log('[GreetingSection] Triggering daily briefing', {
                    hasImportantChanges,
                    isFirstLoginToday,
                    overdueCount: data.overdueTaskCount,
                    todayCount: data.todayTaskCount,
                })

                // 延迟发送，确保 AI Panel 已加载
                setTimeout(() => {
                    // 通过自定义事件通知 AI Panel
                    window.dispatchEvent(new CustomEvent('ai-daily-briefing', {
                        detail: { prompt, data }
                    }))

                    // 标记已问候
                    sessionStorage.setItem('ai-has-greeted', 'true')
                    localStorage.setItem('ai-last-greet-date', today)
                }, 1500) // 延迟 1.5 秒，让页面完全加载

            } catch (error) {
                console.error('[GreetingSection] Failed to fetch briefing data:', error)
            }
        }

        fetchBriefing()
    }, [hasTriggered])

    // 这个组件不渲染任何 UI
    return null
}
