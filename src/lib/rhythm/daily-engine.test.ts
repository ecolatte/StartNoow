import { describe, expect, it } from 'vitest'
import {
    buildDailyRhythmActionPlan,
    computeOffsetScore,
    evaluateCooldownTrigger,
    evaluateDailyRhythm,
    getDailyRhythmZone,
    getEffectiveDailyRhythmZone,
    shouldRecoverFromCooldown,
} from './daily-engine'

describe('daily rhythm engine', () => {
    it('maps baseline load to a neutral score', () => {
        expect(computeOffsetScore(20, 20)).toBe(0)
    })

    it('maps load above and below baseline symmetrically by direction', () => {
        expect(computeOffsetScore(32, 20)).toBeGreaterThan(0)
        expect(computeOffsetScore(8, 20)).toBeLessThan(0)
    })

    it('resolves zones from score thresholds', () => {
        expect(getDailyRhythmZone(75)).toBe('OVERLOAD')
        expect(getDailyRhythmZone(35)).toBe('HIGH_PRESSURE')
        expect(getDailyRhythmZone(0)).toBe('HEALTHY')
        expect(getDailyRhythmZone(-35)).toBe('RECOVERY')
        expect(getDailyRhythmZone(-75)).toBe('UNDER_RHYTHM')
    })

    it('expands healthy display zone during cooldown for moderate low scores', () => {
        expect(getEffectiveDailyRhythmZone('RECOVERY', 'COOLDOWN', -30)).toBe('HEALTHY')
        expect(getEffectiveDailyRhythmZone('UNDER_RHYTHM', 'COOLDOWN', -50)).toBe('UNDER_RHYTHM')
        expect(getEffectiveDailyRhythmZone('HIGH_PRESSURE', 'COOLDOWN', 25)).toBe('HIGH_PRESSURE')
    })

    it('triggers cooldown from consecutive overload first', () => {
        expect(evaluateCooldownTrigger({
            recentScores: [70, 66, 60, 15, -10],
            hasRecoveryDayIn7d: true,
            recoveryIntrusionStreak: 0,
        })).toBe('CONSECUTIVE_OVERLOAD')
    })

    it('recovers cooldown only after pressure drops and a healthy day appears', () => {
        expect(shouldRecoverFromCooldown([10, 5, -5, 0, 18, 12, 15])).toBe(true)
        expect(shouldRecoverFromCooldown([25, 21, 20, 18, 12, 15, 10])).toBe(false)
    })

    it('derives recovery tags and actions on natural recovery days', () => {
        const result = evaluateDailyRhythm({
            rawLoad: 4,
            baselineLoad14d: 20,
            highPressureStreak: 0,
            recoveryDayIn7d: true,
            isNaturalRecoveryDay: true,
        })

        expect(result.baseZone).toBe('UNDER_RHYTHM')
        expect(result.contextType).toBe('NATURAL_RECOVERY_DAY')
        expect(result.reasonTags).toContain('正常恢复')
        expect(result.actionPlan.actions[0]?.type).toBe('protect_recovery')
    })

    it('derives overload tags and actions from planning distortion and weak recovery', () => {
        const result = evaluateDailyRhythm({
            rawLoad: 40,
            baselineLoad14d: 18,
            planningChangeCount: 3,
            temporaryTaskRatio: 0.5,
            unscheduledExecutionRatio: 0.4,
            activeProjectCount: 4,
            interruptCount: 2,
            recoveryDayIn7d: false,
        })

        expect(result.baseZone).toBe('OVERLOAD')
        expect(result.reasonTags).toEqual(['恢复不足', '计划失真'])
        expect(result.actionPlan.priority).toBe('high')
        expect(result.actionPlan.actions.map((action) => action.type)).toContain('reduce_load')
    })

    it('builds a low-priority steady-state action plan for healthy days', () => {
        const plan = buildDailyRhythmActionPlan('HEALTHY', [])
        expect(plan.priority).toBe('low')
        expect(plan.actions).toHaveLength(0)
    })
})
