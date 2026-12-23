export const DAILY_RHYTHM_MODEL_VERSION = '2026-04-22-v1'

export type DailyRhythmZone =
    | 'OVERLOAD'
    | 'HIGH_PRESSURE'
    | 'HEALTHY'
    | 'RECOVERY'
    | 'UNDER_RHYTHM'

export type DailyRhythmContextType =
    | 'STANDARD_WORKDAY'
    | 'NATURAL_RECOVERY_DAY'
    | 'COOLDOWN'
    | 'SPRINT_WINDOW'
    | 'ANOMALOUS_DATA'

export type CooldownTriggerType =
    | 'CONSECUTIVE_OVERLOAD'
    | 'HIGH_PRESSURE_DENSITY'
    | 'HIGH_PRESSURE_AVERAGE'
    | 'RECOVERY_INTRUSION'

export type DailyRhythmReasonTag =
    | '负载过高'
    | '计划失真'
    | '执行碎片化'
    | '恢复不足'
    | '正常恢复'
    | '推进不足'

export type DailyRhythmActionType =
    | 'reduce_load'
    | 'protect_recovery'
    | 'stabilize_plan'
    | 'reduce_interruptions'
    | 'increase_progress'

export interface DailyRhythmSignals {
    rawLoad: number
    baselineLoad14d: number
    loadDelta: number
    planningChangeCount: number
    temporaryTaskRatio: number
    unscheduledExecutionRatio: number
    activeProjectCount: number
    interruptCount: number
    highPressureStreak: number
    recoveryDayIn7d: boolean
    crossZoneCount7d: number
    volatility7d: number
    intrusionOnRecoveryDay: boolean
    isColdStart: boolean
}

export interface DailyRhythmActionPlan {
    priority: 'low' | 'medium' | 'high'
    summary: string
    actions: Array<{
        type: DailyRhythmActionType
        label: string
        payload: Record<string, unknown>
    }>
}

export interface DailyRhythmComputationResult {
    offsetScore: number
    baseZone: DailyRhythmZone
    effectiveZone: DailyRhythmZone
    contextType: DailyRhythmContextType
    reasonTags: DailyRhythmReasonTag[]
    actionPlan: DailyRhythmActionPlan
}

export interface DailyRhythmEvaluationInput {
    rawLoad: number
    baselineLoad14d: number
    planningChangeCount?: number
    temporaryTaskRatio?: number
    unscheduledExecutionRatio?: number
    activeProjectCount?: number
    interruptCount?: number
    highPressureStreak?: number
    recoveryDayIn7d?: boolean
    crossZoneCount7d?: number
    volatility7d?: number
    intrusionOnRecoveryDay?: boolean
    isColdStart?: boolean
    isNaturalRecoveryDay?: boolean
    cooldownActive?: boolean
    sprintWindowActive?: boolean
    anomalousData?: boolean
}

export interface CooldownTriggerEvaluationInput {
    recentScores: number[]
    hasRecoveryDayIn7d: boolean
    recoveryIntrusionStreak: number
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value))
}

function round1(value: number): number {
    return Math.round(value * 10) / 10
}

function roundInt(value: number): number {
    return Math.round(value)
}

export function computeDailyBandwidth(baselineLoad14d: number): number {
    return round1(Math.max(baselineLoad14d * 0.35, 6))
}

export function computeOffsetScore(rawLoad: number, baselineLoad14d: number): number {
    const bandwidth = computeDailyBandwidth(baselineLoad14d)
    const normalizedDelta = (rawLoad - baselineLoad14d) / bandwidth
    const score = 100 * Math.tanh(normalizedDelta * 0.9)

    return clamp(roundInt(score), -100, 100)
}

export function getDailyRhythmZone(offsetScore: number): DailyRhythmZone {
    if (offsetScore >= 60) return 'OVERLOAD'
    if (offsetScore >= 20) return 'HIGH_PRESSURE'
    if (offsetScore >= -19) return 'HEALTHY'
    if (offsetScore >= -59) return 'RECOVERY'
    return 'UNDER_RHYTHM'
}

export function resolveDailyRhythmContextType(input: {
    isNaturalRecoveryDay?: boolean
    cooldownActive?: boolean
    sprintWindowActive?: boolean
    anomalousData?: boolean
}): DailyRhythmContextType {
    if (input.anomalousData) return 'ANOMALOUS_DATA'
    if (input.cooldownActive) return 'COOLDOWN'
    if (input.sprintWindowActive) return 'SPRINT_WINDOW'
    if (input.isNaturalRecoveryDay) return 'NATURAL_RECOVERY_DAY'
    return 'STANDARD_WORKDAY'
}

export function getEffectiveDailyRhythmZone(
    baseZone: DailyRhythmZone,
    contextType: DailyRhythmContextType,
    offsetScore: number
): DailyRhythmZone {
    if (contextType !== 'COOLDOWN') {
        return baseZone
    }

    if (offsetScore >= 20) {
        return baseZone
    }

    if (offsetScore >= -35) {
        return 'HEALTHY'
    }

    return baseZone
}

export function evaluateCooldownTrigger(input: CooldownTriggerEvaluationInput): CooldownTriggerType | null {
    const recentScores = input.recentScores.slice(0, 7)
    if (recentScores.length === 0) return null

    const firstThree = recentScores.slice(0, 3)
    if (firstThree.length === 3 && firstThree.every((score) => score >= 60)) {
        return 'CONSECUTIVE_OVERLOAD'
    }

    const highPressureDays = recentScores.filter((score) => score >= 20).length
    if (highPressureDays >= 5) {
        return 'HIGH_PRESSURE_DENSITY'
    }

    const averageScore = recentScores.reduce((sum, score) => sum + score, 0) / recentScores.length
    if (averageScore >= 35 && !input.hasRecoveryDayIn7d) {
        return 'HIGH_PRESSURE_AVERAGE'
    }

    if (input.recoveryIntrusionStreak >= 2) {
        return 'RECOVERY_INTRUSION'
    }

    return null
}

export function shouldRecoverFromCooldown(recentScores: number[]): boolean {
    if (recentScores.length < 3) return false

    const lastThree = recentScores.slice(0, 3)
    const averageScore = recentScores.slice(0, 7).reduce((sum, score) => sum + score, 0) / Math.min(recentScores.length, 7)

    return lastThree.every((score) => score < 60)
        && lastThree.some((score) => score >= -20 && score <= 19)
        && averageScore < 20
}

export function deriveDailyRhythmSignals(input: DailyRhythmEvaluationInput): DailyRhythmSignals {
    return {
        rawLoad: round1(input.rawLoad),
        baselineLoad14d: round1(input.baselineLoad14d),
        loadDelta: round1(input.rawLoad - input.baselineLoad14d),
        planningChangeCount: input.planningChangeCount ?? 0,
        temporaryTaskRatio: round1(input.temporaryTaskRatio ?? 0),
        unscheduledExecutionRatio: round1(input.unscheduledExecutionRatio ?? 0),
        activeProjectCount: input.activeProjectCount ?? 0,
        interruptCount: input.interruptCount ?? 0,
        highPressureStreak: input.highPressureStreak ?? 0,
        recoveryDayIn7d: input.recoveryDayIn7d ?? false,
        crossZoneCount7d: input.crossZoneCount7d ?? 0,
        volatility7d: round1(input.volatility7d ?? 0),
        intrusionOnRecoveryDay: input.intrusionOnRecoveryDay ?? false,
        isColdStart: input.isColdStart ?? false,
    }
}

export function inferDailyRhythmReasonTags(
    baseZone: DailyRhythmZone,
    contextType: DailyRhythmContextType,
    signals: DailyRhythmSignals
): DailyRhythmReasonTag[] {
    const tags: DailyRhythmReasonTag[] = []

    if (contextType === 'NATURAL_RECOVERY_DAY' && (baseZone === 'RECOVERY' || baseZone === 'UNDER_RHYTHM')) {
        tags.push('正常恢复')
    }

    if ((baseZone === 'OVERLOAD' || baseZone === 'HIGH_PRESSURE') && !signals.recoveryDayIn7d) {
        tags.push('恢复不足')
    }

    if (
        (baseZone === 'OVERLOAD' || baseZone === 'HIGH_PRESSURE')
        && (
            signals.planningChangeCount >= 2
            || signals.temporaryTaskRatio >= 0.3
            || signals.unscheduledExecutionRatio >= 0.3
        )
    ) {
        tags.push('计划失真')
    }

    if (
        (baseZone === 'OVERLOAD' || baseZone === 'HIGH_PRESSURE')
        && (
            signals.activeProjectCount >= 3
            || signals.interruptCount >= 2
            || signals.crossZoneCount7d >= 3
        )
    ) {
        tags.push('执行碎片化')
    }

    if ((baseZone === 'OVERLOAD' || baseZone === 'HIGH_PRESSURE') && tags.length === 0) {
        tags.push('负载过高')
    }

    if (
        contextType !== 'NATURAL_RECOVERY_DAY'
        && (baseZone === 'RECOVERY' || baseZone === 'UNDER_RHYTHM')
        && signals.highPressureStreak === 0
    ) {
        tags.push('推进不足')
    }

    const priority: DailyRhythmReasonTag[] = [
        '恢复不足',
        '计划失真',
        '执行碎片化',
        '负载过高',
        '正常恢复',
        '推进不足',
    ]

    const uniqueTags = [...new Set(tags)]
    return priority.filter((tag) => uniqueTags.includes(tag)).slice(0, 2)
}

export function buildDailyRhythmActionPlan(
    effectiveZone: DailyRhythmZone,
    reasonTags: DailyRhythmReasonTag[]
): DailyRhythmActionPlan {
    if (effectiveZone === 'OVERLOAD' || effectiveZone === 'HIGH_PRESSURE') {
        const actions: DailyRhythmActionPlan['actions'] = []

        if (reasonTags.includes('计划失真')) {
            actions.push({
                type: 'stabilize_plan',
                label: '减少当天排期改动',
                payload: {},
            })
        }

        if (reasonTags.includes('执行碎片化')) {
            actions.push({
                type: 'reduce_interruptions',
                label: '压缩插单和上下文切换',
                payload: {},
            })
        }

        actions.unshift({
            type: 'reduce_load',
            label: '推迟 1-2 个非紧急任务',
            payload: {},
        })

        if (reasonTags.includes('恢复不足')) {
            actions.push({
                type: 'protect_recovery',
                label: '锁定下一次恢复时段',
                payload: {},
            })
        }

        return {
            priority: effectiveZone === 'OVERLOAD' ? 'high' : 'medium',
            summary: effectiveZone === 'OVERLOAD'
                ? '今天已明显超出适配带宽，建议立刻减负并保护恢复窗口。'
                : '今天已偏离适配带宽上沿，建议控制新增任务并稳定排期。',
            actions: actions.slice(0, 3),
        }
    }

    if (reasonTags.includes('正常恢复')) {
        return {
            priority: 'low',
            summary: '当前处于正常恢复节奏，重点是保护恢复窗口不被侵占。',
            actions: [{
                type: 'protect_recovery',
                label: '保持恢复时段不被打断',
                payload: {},
            }],
        }
    }

    if (reasonTags.includes('推进不足')) {
        return {
            priority: 'medium',
            summary: '当前节律偏低且不属于正常恢复，建议补一个清晰的小推进动作。',
            actions: [{
                type: 'increase_progress',
                label: '安排一个可明确完成的小任务',
                payload: {},
            }],
        }
    }

    return {
        priority: 'low',
        summary: '当前整体处于适配带宽内，保持稳定节奏即可。',
        actions: [],
    }
}

export function evaluateDailyRhythm(input: DailyRhythmEvaluationInput): DailyRhythmComputationResult {
    const contextType = resolveDailyRhythmContextType({
        isNaturalRecoveryDay: input.isNaturalRecoveryDay,
        cooldownActive: input.cooldownActive,
        sprintWindowActive: input.sprintWindowActive,
        anomalousData: input.anomalousData,
    })
    const signals = deriveDailyRhythmSignals(input)
    const offsetScore = computeOffsetScore(input.rawLoad, input.baselineLoad14d)
    const baseZone = getDailyRhythmZone(offsetScore)
    const effectiveZone = getEffectiveDailyRhythmZone(baseZone, contextType, offsetScore)
    const reasonTags = inferDailyRhythmReasonTags(baseZone, contextType, signals)
    const actionPlan = buildDailyRhythmActionPlan(effectiveZone, reasonTags)

    return {
        offsetScore,
        baseZone,
        effectiveZone,
        contextType,
        reasonTags,
        actionPlan,
    }
}
