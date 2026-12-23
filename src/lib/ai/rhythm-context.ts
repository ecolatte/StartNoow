import type { OperationSurface } from '@/lib/ai/operation-scope'
import type { DailyRhythmContextType, DailyRhythmZone } from '@/lib/rhythm/daily-engine'
import {
    ensureUserDailyRhythmCoverage,
    getActiveCooldownWindow,
    getUserDailyRhythmRange,
    getUserWeeklyRhythmSummary,
    getWorkspaceDailyRhythmOverview,
    type DailyRhythmPoint,
    type ProjectDailyRhythmSummary,
    type WeeklyRhythmSummary,
    type WorkspaceDailyRhythmOverview,
    type WorkspaceDailyRhythmUserSummary,
} from '@/lib/rhythm/daily-service'

export interface AIRhythmContext {
    anchorDate: Date
    personal: WorkspaceDailyRhythmUserSummary | null
    summary7d: Omit<WeeklyRhythmSummary, 'points'>
    activeCooldown: {
        startDate: Date
        endDate: Date
        triggerType: string
    } | null
    workspace: WorkspaceDailyRhythmOverview
    project: ProjectDailyRhythmSummary | null
    points: DailyRhythmPoint[]
}

function addDays(date: Date, days: number) {
    const next = new Date(date)
    next.setUTCDate(next.getUTCDate() + days)
    return next
}

function formatSignedScore(score: number) {
    if (score > 0) return `+${score.toFixed(1)}`
    return score.toFixed(1)
}

function formatDate(date: Date) {
    return `${date.getMonth() + 1}/${date.getDate()}`
}

function getZoneLabel(zone: DailyRhythmZone) {
    switch (zone) {
        case 'OVERLOAD':
            return '过载预警'
        case 'HIGH_PRESSURE':
            return '高压可控'
        case 'HEALTHY':
            return '健康适配'
        case 'RECOVERY':
            return '回落恢复'
        case 'UNDER_RHYTHM':
            return '低节律失衡'
    }
}

function getContextLabel(contextType: DailyRhythmContextType) {
    switch (contextType) {
        case 'NATURAL_RECOVERY_DAY':
            return '自然恢复日'
        case 'COOLDOWN':
            return 'Cooldown'
        case 'SPRINT_WINDOW':
            return '冲刺窗口'
        case 'ANOMALOUS_DATA':
            return '异常数据'
        case 'STANDARD_WORKDAY':
            return '标准工作日'
    }
}

export function shouldInjectAIRhythmContext(input: {
    message: string
    surface?: OperationSurface
}) {
    if (input.surface === 'weekly-plan') {
        return true
    }

    return /IRS|节律|负载|压力|过载|恢复|Cooldown|cooldown|周计划|排期|减负|工作量|任务太多|今天.*任务|任务.*安排/i.test(input.message)
}

export async function getAIRhythmContext(input: {
    workspaceId: string
    userId: string
    referenceDate?: Date
    projectId?: string
}): Promise<AIRhythmContext | null> {
    const anchorDate = input.referenceDate ?? new Date()
    const pointsStartDate = addDays(anchorDate, -13)
    const summaryStartDate = addDays(anchorDate, -6)

    await ensureUserDailyRhythmCoverage(input.workspaceId, input.userId, pointsStartDate, anchorDate)

    const [points, summary7d, activeCooldown, workspace] = await Promise.all([
        getUserDailyRhythmRange(input.workspaceId, input.userId, pointsStartDate, anchorDate),
        getUserWeeklyRhythmSummary(input.workspaceId, input.userId, summaryStartDate, anchorDate),
        getActiveCooldownWindow(input.workspaceId, input.userId, anchorDate),
        getWorkspaceDailyRhythmOverview(input.workspaceId, anchorDate, input.userId),
    ])

    const personal = workspace.users.find((user) => user.userId === input.userId) ?? null
    const project = input.projectId
        ? workspace.projectSummaries.find((summary) => summary.projectId === input.projectId) ?? null
        : null

    return {
        anchorDate,
        personal,
        summary7d: {
            userId: summary7d.userId,
            startDate: summary7d.startDate,
            endDate: summary7d.endDate,
            averageOffsetScore: summary7d.averageOffsetScore,
            crossZoneCount7d: summary7d.crossZoneCount7d,
            volatility7d: summary7d.volatility7d,
            highPressureStreak: summary7d.highPressureStreak,
            hasRecoveryDay: summary7d.hasRecoveryDay,
            recoveryWindowIntruded: summary7d.recoveryWindowIntruded,
        },
        activeCooldown: activeCooldown
            ? {
                startDate: activeCooldown.startDate,
                endDate: activeCooldown.endDate,
                triggerType: activeCooldown.triggerType,
            }
            : null,
        workspace,
        project,
        points,
    }
}

export function buildAIRhythmContextPrompt(context: AIRhythmContext | null): string {
    if (!context?.personal) {
        return ''
    }

    const personal = context.personal
    const lines = [
        '## IRS 2.0 节律上下文',
        `- 今日个人偏移：${formatSignedScore(personal.offsetScore)}（${getZoneLabel(personal.effectiveZone)}，${getContextLabel(personal.contextType)}）`,
        `- 今日负载：${personal.rawLoad.toFixed(1)} / 14d 基线 ${personal.baselineLoad14d.toFixed(1)}`,
        `- 7d 均值：${formatSignedScore(context.summary7d.averageOffsetScore)}；连续高压 ${context.summary7d.highPressureStreak} 天；波动 ${context.summary7d.volatility7d.toFixed(1)}；跨区 ${context.summary7d.crossZoneCount7d} 次`,
        `- 恢复信号：${context.summary7d.hasRecoveryDay ? '最近 7 天有恢复日' : '最近 7 天未识别到恢复日'}；${context.summary7d.recoveryWindowIntruded ? '恢复窗口被侵占' : '恢复窗口未侵占'}`,
    ]

    if (personal.reasonTags.length > 0) {
        lines.push(`- 今日主因：${personal.reasonTags.join('、')}`)
    }

    if (personal.actionSummary) {
        lines.push(`- 建议动作：${personal.actionSummary}`)
    }

    if (context.activeCooldown) {
        lines.push(`- Cooldown：${formatDate(context.activeCooldown.startDate)}-${formatDate(context.activeCooldown.endDate)}，触发类型 ${context.activeCooldown.triggerType}`)
    }

    if (context.workspace.userCount > 1) {
        lines.push(`- 团队今日：${context.workspace.userCount} 人有记录，均值 ${formatSignedScore(context.workspace.averageOffsetScore)}，高压/过载 ${context.workspace.highPressureUserCount} 人，恢复 ${context.workspace.recoveryUserCount} 人`)
    }

    if (context.project) {
        lines.push(`- 当前项目今日：${context.project.projectName}，${context.project.contributorCount} 名贡献者，${context.project.taskCount} 个节律相关任务，项目均值 ${formatSignedScore(context.project.averageOffsetScore)}，高压/过载 ${context.project.highPressureUserCount} 人`)
        if (context.project.reasonTags.length > 0) {
            lines.push(`- 当前项目主因：${context.project.reasonTags.join('、')}`)
        }
    }

    lines.push(
        '使用规则：当用户要求排期、增减任务、调整优先级或询问工作状态时，结合 IRS 信号给建议；高压/过载优先减负、保护恢复、稳定排期；低节律且非自然恢复时建议安排小推进。不要把 IRS 当绩效评价。'
    )

    return lines.join('\n')
}
