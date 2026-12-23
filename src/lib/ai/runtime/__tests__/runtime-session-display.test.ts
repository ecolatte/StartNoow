import { describe, expect, it } from 'vitest'
import {
    getRuntimeEngineLabel,
    resolveRuntimeSessionBadge,
    resolveWaitingLocalPickupStatusLabel,
} from '../runtime-session-display'

describe('runtime-session-display', () => {
    it('normalizes runtime engine labels', () => {
        expect(getRuntimeEngineLabel('  CODEX  ')).toBe('CODEX')
        expect(getRuntimeEngineLabel('')).toBeNull()
        expect(getRuntimeEngineLabel(null)).toBeNull()
    })

    it('returns a resume badge for resumable local pickup tasks', () => {
        expect(resolveRuntimeSessionBadge({
            executionState: 'WAITING_LOCAL_PICKUP',
            runtimeSessionResumable: true,
        })).toEqual({
            label: '继续执行',
            tone: 'resume',
        })
    })

    it('returns a start badge for non-resumable local pickup tasks', () => {
        expect(resolveRuntimeSessionBadge({
            laneId: 'WAITING_LOCAL_PICKUP',
            runtimeSessionResumable: false,
        })).toEqual({
            label: '新启动',
            tone: 'start',
        })
    })

    it('returns a resumable badge outside the pickup lane when a session can be resumed', () => {
        expect(resolveRuntimeSessionBadge({
            laneId: 'BLOCKED',
            runtimeSessionResumable: true,
        })).toEqual({
            label: '可续跑',
            tone: 'resume',
        })
    })

    it('returns null when there is no pickup or resumable session signal', () => {
        expect(resolveRuntimeSessionBadge({
            executionState: 'BLOCKED',
            runtimeSessionResumable: false,
        })).toBeNull()
    })

    it('resolves the task detail waiting label from resumable state', () => {
        expect(resolveWaitingLocalPickupStatusLabel(true)).toBe('待继续执行')
        expect(resolveWaitingLocalPickupStatusLabel(false)).toBe('待本地启动')
        expect(resolveWaitingLocalPickupStatusLabel(null)).toBe('待本地启动')
    })
})
