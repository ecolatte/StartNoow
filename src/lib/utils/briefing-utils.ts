import type { DailyBriefingData } from '@/app/actions/briefing'

/**
 * 生成早报提示词（供 AI 使用）
 * 纯工具函数，不是 server action
 */
export function generateBriefingPrompt(data: DailyBriefingData): string {
    const { currentHour, isWeekend, userName } = data
    
    // 根据时间生成问候语类型
    let timeOfDay = '早上'
    if (currentHour >= 12 && currentHour < 14) {
        timeOfDay = '中午'
    } else if (currentHour >= 14 && currentHour < 18) {
        timeOfDay = '下午'
    } else if (currentHour >= 18) {
        timeOfDay = '晚上'
    }

    return `System: 用户刚刚登录 Dashboard。请根据以下数据生成一条友好的问候消息。

用户数据：
- 用户名：${userName || '用户'}
- 时间段：${timeOfDay}
- 是否周末：${isWeekend ? '是' : '否'}
- 今日待办任务：${data.todayTaskCount} 个
- 逾期任务：${data.overdueTaskCount} 个
- 今日已完成：${data.completedTodayCount} 个
- 活跃项目：${data.activeProjectCount} 个

要求：
1. 保持简短友好（2-3句话）
2. 如果有逾期任务，温和提醒
3. 如果是周末，可以轻松一点
4. 不要列举所有数据，选择最重要的1-2个提及
5. 使用 emoji 增加亲和力`
}
