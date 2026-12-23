const DESTRUCTIVE_PLANNING_ONBOARDING_TOOLS = new Set([
    'createProject',
    'updateProject',
    'manageProjectPhases',
    'batchManageTasks',
    'createTask',
    'applyProjectBlueprint',
])

const PLANNING_BLUEPRINT_TOOL_NAMES = new Set([
    'openBlueprint',
    'generateProjectPlan',
    'updateProjectBlueprint',
    'updateBlueprintStructure',
    'updateBlueprintPhase',
    'updateBlueprintTask',
    'updateBlueprintSubtask',
    'addBlueprintPhase',
    'addBlueprintTask',
    'addBlueprintSubtask',
    'moveBlueprintTask',
    'deleteBlueprintPhase',
    'deleteBlueprintTask',
    'deleteBlueprintSubtask',
    'closeBlueprint',
])

const SERVER_REQUIRED_PLANNING_TOOL_NAMES = new Set([
    'applyProjectBlueprint',
])

const ACTIVE_PLANNING_SESSION_STATUSES = new Set([
    'ACTIVE',
    'READY_TO_APPLY',
    'INTERRUPTED',
])

const RESUMABLE_PLANNING_SESSION_STATUSES = new Set([
    ...ACTIVE_PLANNING_SESSION_STATUSES,
    'PAUSED',
])

const PLANNING_CONTINUATION_REGEX =
    /继续|规划|蓝图|项目|阶段|任务|结构|拆解|补齐|调整|修改|写入|写进|应用|落库|确认|创建项目|确认创建|保存规划|同步|暂停|停止|放弃|resume|continue|blueprint|planning|project|phase|task|apply/i

const PROJECT_BLUEPRINT_APPLY_CONFIRMATION_REGEX =
    /写入项目|写进项目|写到项目|应用规划|应用蓝图|同步(?:项目)?结构|同步到项目|落库|确认写入|保存规划|确认创建|创建吧|创建这个项目|按.*创建项目|(?:把|将).*(?:规划|蓝图|阶段|任务).*(?:写入|写进|写到|同步|应用|落库).*(?:项目)?|按(?:这个|此|当前|刚才).*(?:规划|蓝图).*(?:创建|写入|应用|落库)/i

type PlanningSessionLike = {
    status?: unknown
}

function stripInjectedContext(message: string): string {
    return message
        .replace(/<active_context\b[^>]*\/>\s*/gi, '')
        .trim()
}

export function filterPlanningOnboardingTools<T>(
    tools: Record<string, T>,
    shouldFilter: boolean
): Record<string, T> {
    if (!shouldFilter) {
        return tools
    }

    const filtered = { ...tools }
    for (const toolName of DESTRUCTIVE_PLANNING_ONBOARDING_TOOLS) {
        delete filtered[toolName]
    }
    return filtered
}

export function hasExplicitProjectBlueprintApplyIntent(userMessage: string): boolean {
    return PROJECT_BLUEPRINT_APPLY_CONFIRMATION_REGEX.test(stripInjectedContext(userMessage))
}

export function filterPrematureProjectBlueprintApplyTool<T>(
    tools: Record<string, T>,
    userMessage: string
): Record<string, T> {
    if (!('applyProjectBlueprint' in tools) || hasExplicitProjectBlueprintApplyIntent(userMessage)) {
        return tools
    }

    const filtered = { ...tools }
    delete filtered.applyProjectBlueprint
    return filtered
}

export function hasExecutionPlanTools(input: {
    activeSkillTools?: unknown[] | null
    executionPlanSkillTools?: unknown[] | null
    executionPlanSubAgentTools?: unknown[] | null
}): boolean {
    return Boolean(
        (input.activeSkillTools && input.activeSkillTools.length > 0)
        || (input.executionPlanSkillTools && input.executionPlanSkillTools.length > 0)
        || (input.executionPlanSubAgentTools && input.executionPlanSubAgentTools.length > 0)
    )
}

export function shouldForceProjectManagerForPlanningSession(input: {
    planningSession?: PlanningSessionLike | null
    userMessage: string
}): boolean {
    const status = typeof input.planningSession?.status === 'string'
        ? input.planningSession.status
        : null
    if (!status || !RESUMABLE_PLANNING_SESSION_STATUSES.has(status)) {
        return false
    }

    const normalizedMessage = stripInjectedContext(input.userMessage)
    if (!normalizedMessage) {
        return ACTIVE_PLANNING_SESSION_STATUSES.has(status)
    }

    return PLANNING_CONTINUATION_REGEX.test(normalizedMessage)
}

export function buildEmptyResponseFallback(input: {
    toolCallLogs: Array<{ toolName: string; result?: { success?: boolean; message?: string; error?: string } | null }>
}): string {
    const firstFailedTool = input.toolCallLogs.find(log => log.result?.success === false)
    if (firstFailedTool) {
        return `执行「${firstFailedTool.toolName}」时失败：${firstFailedTool.result?.message || firstFailedTool.result?.error || '未知错误'}`
    }

    const firstMissingServerPlanningTool = input.toolCallLogs.find(log =>
        SERVER_REQUIRED_PLANNING_TOOL_NAMES.has(log.toolName) && !log.result
    )
    if (firstMissingServerPlanningTool) {
        return `项目蓝图未能写入：规划工具「${firstMissingServerPlanningTool.toolName}」没有返回执行结果，请重新确认后再写入。`
    }

    const hasPlanningUiToolCall = input.toolCallLogs.some(log =>
        PLANNING_BLUEPRINT_TOOL_NAMES.has(log.toolName)
    )
    if (hasPlanningUiToolCall) {
        return '项目蓝图已更新。你可以继续细化阶段、任务和时间安排；确认无误后再明确说“应用规划”。'
    }

    return input.toolCallLogs.length > 0
        ? '操作已执行完成。你可以继续补充需求，我会基于当前项目继续优化规划。'
        : '我已收到你的信息。请先补充项目目标、周期和关键阶段，我再给出可执行的规划方案。'
}
