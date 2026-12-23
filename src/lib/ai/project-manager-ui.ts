import type { ProjectAiPanelState } from '@/app/actions/project-ai-panel'
import type { ChatAgentIdentity } from '@/lib/ai/chat-agent-identity'

export type ProjectAiPanelAction = NonNullable<ProjectAiPanelState['primaryAction']>

export interface ProjectManagerAlertMetric {
    label: string
    value: string
    emphasize?: boolean
}

export interface ProjectManagerAlertCardData {
    tone: ProjectAiPanelState['pulseCard']['tone']
    label: string
    title: string
    summary: string
    metrics: ProjectManagerAlertMetric[]
    details: string[]
    primaryAction: ProjectAiPanelAction | null
    secondaryAction: ProjectAiPanelAction | null
}

export interface ProjectManagerStreamUpdate {
    content: string
    card: ProjectManagerAlertCardData
}

type ToneStyle = {
    shell: string
    badge: string
    accent: string
    muted: string
}

const TONE_STYLES: Record<ProjectAiPanelState['pulseCard']['tone'], ToneStyle> = {
    neutral: {
        shell: 'border-zinc-200/70 bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.96),_rgba(255,255,255,0.72)_28%,_rgba(244,244,245,0.92)_100%)] dark:border-zinc-800/80 dark:bg-[radial-gradient(circle_at_top_left,_rgba(39,39,42,0.92),_rgba(24,24,27,0.88)_32%,_rgba(9,9,11,0.96)_100%)]',
        badge: 'border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200',
        accent: 'text-zinc-700 dark:text-zinc-200',
        muted: 'text-zinc-500 dark:text-zinc-400',
    },
    info: {
        shell: 'border-sky-200/80 bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.98),_rgba(234,246,255,0.88)_28%,_rgba(224,242,254,0.95)_100%)] dark:border-sky-900/70 dark:bg-[radial-gradient(circle_at_top_left,_rgba(14,116,144,0.24),_rgba(8,47,73,0.74)_28%,_rgba(2,6,23,0.96)_100%)]',
        badge: 'border-sky-200 bg-sky-100 text-sky-700 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200',
        accent: 'text-sky-700 dark:text-sky-200',
        muted: 'text-sky-700/75 dark:text-sky-100/70',
    },
    warning: {
        shell: 'border-amber-200/80 bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.98),_rgba(255,245,229,0.88)_28%,_rgba(254,243,199,0.92)_100%)] dark:border-amber-900/70 dark:bg-[radial-gradient(circle_at_top_left,_rgba(217,119,6,0.24),_rgba(120,53,15,0.68)_28%,_rgba(17,24,39,0.97)_100%)]',
        badge: 'border-amber-200 bg-amber-100 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200',
        accent: 'text-amber-700 dark:text-amber-200',
        muted: 'text-amber-800/80 dark:text-amber-100/70',
    },
    positive: {
        shell: 'border-emerald-200/80 bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.98),_rgba(236,253,245,0.88)_28%,_rgba(209,250,229,0.92)_100%)] dark:border-emerald-900/70 dark:bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.24),_rgba(6,78,59,0.66)_28%,_rgba(6,23,23,0.97)_100%)]',
        badge: 'border-emerald-200 bg-emerald-100 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
        accent: 'text-emerald-700 dark:text-emerald-200',
        muted: 'text-emerald-800/80 dark:text-emerald-100/70',
    },
}

export const PROJECT_MANAGER_CHAT_IDENTITY: ChatAgentIdentity = {
    agentId: 'project-manager',
    agentName: '陆行舟',
    agentIcon: '🗂️',
    showAgentIdentity: true,
}

export function getProjectManagerToneStyle(
    tone: ProjectAiPanelState['pulseCard']['tone']
): ToneStyle {
    return TONE_STYLES[tone]
}

export function formatProjectManagerTime(value: string | null | undefined): string | null {
    if (!value) {
        return null
    }

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return null
    }

    return new Intl.DateTimeFormat('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)
}

function buildDecisionAlertCardData(state: ProjectAiPanelState): ProjectManagerAlertCardData {
    const decisionCard = state.decisionCard

    if (!decisionCard) {
        return buildStatusAlertCardData(state)
    }

    return {
        tone: 'warning',
        label: '待确认',
        title: decisionCard.title,
        summary: decisionCard.question,
        metrics: [
            {
                label: '待确认',
                value: String(state.pulseCard.metrics.pendingDecisions),
                emphasize: state.pulseCard.metrics.pendingDecisions > 0,
            },
            {
                label: '逾期任务',
                value: String(state.pulseCard.metrics.overdueTasks),
                emphasize: state.pulseCard.metrics.overdueTasks > 0,
            },
        ],
        details: [
            `关联任务：${decisionCard.taskTitle}`,
            decisionCard.contextSummary ? `背景：${decisionCard.contextSummary}` : null,
            decisionCard.impactSummary ? `影响：${decisionCard.impactSummary}` : null,
            decisionCard.recommendedOptionLabel ? `建议：${decisionCard.recommendedOptionLabel}` : null,
            decisionCard.remainingCount > 0 ? `另外还有 ${decisionCard.remainingCount} 个待确认项` : null,
        ].filter((detail): detail is string => Boolean(detail)),
        primaryAction: state.primaryAction,
        secondaryAction: state.secondaryAction,
    }
}

function buildRecoveryAlertCardData(state: ProjectAiPanelState): ProjectManagerAlertCardData {
    const recovery = state.pulseCard.recovery

    if (!recovery) {
        return buildStatusAlertCardData(state)
    }

    return {
        tone: recovery.tone,
        label: recovery.escalatedCount > 0 ? '需介入' : '恢复中',
        title: recovery.escalatedCount > 0 ? '恢复链路已升级' : '恢复链路有进展',
        summary: recovery.summary,
        metrics: [
            {
                label: '自动恢复',
                value: String(recovery.autoRetryCount),
            },
            {
                label: '已升级',
                value: String(recovery.escalatedCount),
                emphasize: recovery.escalatedCount > 0,
            },
        ],
        details: [
            recovery.latestAction
                ? `最近动作：${recovery.latestAction.taskTitle} · ${recovery.latestAction.actionLabel}`
                : null,
            recovery.latestAction?.summary ? `说明：${recovery.latestAction.summary}` : null,
            recovery.escalatedTasks[0]
                ? `待处理任务：${recovery.escalatedTasks[0].taskTitle} · ${recovery.escalatedTasks[0].requestTitle}`
                : null,
        ].filter((detail): detail is string => Boolean(detail)),
        primaryAction: state.primaryAction,
        secondaryAction: state.secondaryAction,
    }
}

function buildStatusAlertCardData(state: ProjectAiPanelState): ProjectManagerAlertCardData {
    return {
        tone: state.pulseCard.tone,
        label: state.pulseCard.statusLabel,
        title: `${state.header.projectName} 状态更新`,
        summary: state.pulseCard.summary,
        metrics: [
            {
                label: '进行中',
                value: String(state.pulseCard.metrics.inProgressTasks),
                emphasize: state.pulseCard.metrics.inProgressTasks > 0,
            },
            {
                label: '未完成',
                value: String(state.pulseCard.metrics.openTasks),
            },
            {
                label: '逾期',
                value: String(state.pulseCard.metrics.overdueTasks),
                emphasize: state.pulseCard.metrics.overdueTasks > 0,
            },
            {
                label: '待确认',
                value: String(state.pulseCard.metrics.pendingDecisions),
                emphasize: state.pulseCard.metrics.pendingDecisions > 0,
            },
        ],
        details: [
            state.pulseCard.topRiskSummary ? `当前风险：${state.pulseCard.topRiskSummary}` : null,
            state.pulseCard.focusTask
                ? `当前盯办：${state.pulseCard.focusTask.title} · ${state.pulseCard.focusTask.reason}`
                : null,
            state.pulseCard.latestActivity ? `最近变化：${state.pulseCard.latestActivity.summary}` : null,
        ].filter((detail): detail is string => Boolean(detail)),
        primaryAction: state.primaryAction,
        secondaryAction: state.secondaryAction,
    }
}

export function buildProjectManagerAlertCardData(
    state: ProjectAiPanelState
): ProjectManagerAlertCardData {
    if (state.decisionCard) {
        return buildDecisionAlertCardData(state)
    }

    if (state.pulseCard.recovery) {
        return buildRecoveryAlertCardData(state)
    }

    return buildStatusAlertCardData(state)
}

export function buildProjectManagerIntroMessageContent(state: ProjectAiPanelState): string {
    const phaseText = state.pulseCard.phaseLabel
        ? `当前阶段是 ${state.pulseCard.phaseLabel}`
        : state.header.metaLabel

    const lines = [
        `${state.pulseCard.statusLabel}。${phaseText}，我已经整理了当前状态。`,
    ]

    if (state.decisionCard) {
        lines.push(`现在最需要处理的是“${state.decisionCard.title}”：${state.decisionCard.question}`)
    } else if (state.pulseCard.topRiskSummary) {
        lines.push(state.pulseCard.topRiskSummary)
    } else if (state.pulseCard.summary) {
        lines.push(state.pulseCard.summary)
    }

    lines.push('你可以继续追问风险、阶段拆解或下一步动作。')

    return lines.join('\n')
}

export function getProjectManagerPanelFingerprint(
    state: ProjectAiPanelState | null
): string | null {
    if (!state) {
        return null
    }

    return JSON.stringify({
        decisionId: state.decisionCard?.id ?? null,
        decisionCreatedAt: state.decisionCard?.createdAt ?? null,
        statusLabel: state.pulseCard.statusLabel,
        topRiskSummary: state.pulseCard.topRiskSummary ?? null,
        focusTaskId: state.pulseCard.focusTask?.id ?? null,
        focusTaskReason: state.pulseCard.focusTask?.reason ?? null,
        recovery: state.pulseCard.recovery
            ? {
                autoRetryCount: state.pulseCard.recovery.autoRetryCount,
                escalatedCount: state.pulseCard.recovery.escalatedCount,
                latestActionCreatedAt: state.pulseCard.recovery.latestAction?.createdAt ?? null,
                firstEscalatedTaskId: state.pulseCard.recovery.escalatedTasks[0]?.taskId ?? null,
            }
            : null,
    })
}

export function buildProjectManagerStreamUpdate(
    currentState: ProjectAiPanelState,
    previousState: ProjectAiPanelState | null
): ProjectManagerStreamUpdate | null {
    if (!previousState) {
        return null
    }

    const previousDecisionId = previousState.decisionCard?.id ?? null
    const currentDecisionId = currentState.decisionCard?.id ?? null
    if (previousDecisionId !== currentDecisionId) {
        return {
            content: currentDecisionId
                ? '我整理出一个新的待确认项，关键内容先放到这里。'
                : '刚才的待确认项已经处理完成，我同步了最新项目状态。',
            card: buildProjectManagerAlertCardData(currentState),
        }
    }

    const previousRecoverySignature = JSON.stringify({
        autoRetryCount: previousState.pulseCard.recovery?.autoRetryCount ?? 0,
        escalatedCount: previousState.pulseCard.recovery?.escalatedCount ?? 0,
        latestActionCreatedAt: previousState.pulseCard.recovery?.latestAction?.createdAt ?? null,
    })
    const currentRecoverySignature = JSON.stringify({
        autoRetryCount: currentState.pulseCard.recovery?.autoRetryCount ?? 0,
        escalatedCount: currentState.pulseCard.recovery?.escalatedCount ?? 0,
        latestActionCreatedAt: currentState.pulseCard.recovery?.latestAction?.createdAt ?? null,
    })

    if (previousRecoverySignature !== currentRecoverySignature) {
        return {
            content: currentState.pulseCard.recovery?.escalatedCount
                ? '恢复链路有新的升级，我把需要你介入的内容发出来。'
                : '恢复链路有进展，我把最新变化同步给你。',
            card: buildProjectManagerAlertCardData(currentState),
        }
    }

    const previousStatusSignature = JSON.stringify({
        statusLabel: previousState.pulseCard.statusLabel,
        topRiskSummary: previousState.pulseCard.topRiskSummary ?? null,
        focusTaskId: previousState.pulseCard.focusTask?.id ?? null,
        focusTaskReason: previousState.pulseCard.focusTask?.reason ?? null,
    })
    const currentStatusSignature = JSON.stringify({
        statusLabel: currentState.pulseCard.statusLabel,
        topRiskSummary: currentState.pulseCard.topRiskSummary ?? null,
        focusTaskId: currentState.pulseCard.focusTask?.id ?? null,
        focusTaskReason: currentState.pulseCard.focusTask?.reason ?? null,
    })

    if (previousStatusSignature !== currentStatusSignature) {
        return {
            content: '项目状态有更新，我把当前最关键的变化整理好了。',
            card: buildProjectManagerAlertCardData(currentState),
        }
    }

    return null
}
