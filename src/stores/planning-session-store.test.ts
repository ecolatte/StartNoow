import { beforeEach, describe, expect, it } from 'vitest'
import {
    getPlanningBlueprintStats,
    mergePlanningBlueprint,
    usePlanningSessionStore,
    type PlanningBlueprint,
} from './planning-session-store'

const baseBlueprint: PlanningBlueprint = {
    name: '网站改版',
    summary: '改版官网体验',
    phases: [
        {
            title: '调研',
            tasks: [
                {
                    title: '访谈用户',
                    subtasks: [{ title: '准备提纲' }],
                },
            ],
        },
    ],
}

describe('planning-session-store', () => {
    beforeEach(() => {
        usePlanningSessionStore.setState({ session: null })
    })

    it('starts a ready-to-apply planning session when the blueprint has tasks', () => {
        const session = usePlanningSessionStore.getState().startSession({
            workspaceId: 'workspace_1',
            projectId: null,
            blueprint: baseBlueprint,
        })

        expect(session.status).toBe('READY_TO_APPLY')
        expect(session.applyMode).toBe('create_new')
        expect(session.title).toBe('网站改版')
        expect(getPlanningBlueprintStats(session.blueprint)).toEqual({
            phaseCount: 1,
            taskCount: 1,
            subtaskCount: 1,
        })
    })

    it('keeps an incomplete session active until structure is ready', () => {
        const store = usePlanningSessionStore.getState()
        store.startSession({
            workspaceId: 'workspace_1',
            blueprint: { name: '空蓝图', phases: [] },
        })

        expect(usePlanningSessionStore.getState().session?.status).toBe('ACTIVE')

        store.updateBlueprint({
            blueprint: baseBlueprint,
            eventSummary: '补齐结构',
        })

        const session = usePlanningSessionStore.getState().session
        expect(session?.status).toBe('READY_TO_APPLY')
        expect(session?.lastEventSummary).toBe('补齐结构')
    })

    it('merges top-level info without losing existing phases', () => {
        const merged = mergePlanningBlueprint(baseBlueprint, {
            name: '新版官网',
            clientName: 'StartNoow',
        })

        expect(merged?.name).toBe('新版官网')
        expect(merged?.clientName).toBe('StartNoow')
        expect(merged?.phases?.[0]?.tasks?.[0]?.title).toBe('访谈用户')
    })

    it('updates blueprint task schedule without replacing persisted project data', () => {
        const store = usePlanningSessionStore.getState()
        store.startSession({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprint: baseBlueprint,
            applyMode: 'update_existing',
        })

        store.updateBlueprintTask(0, 0, {
            startTime: '2026-05-05T01:00:00.000Z',
            endTime: '2026-05-05T03:00:00.000Z',
            dueDate: '2026-05-06T10:00:00.000Z',
        }, '调整蓝图任务时间')

        const task = usePlanningSessionStore.getState().session?.blueprint?.phases?.[0]?.tasks?.[0]
        expect(task).toMatchObject({
            title: '访谈用户',
            startTime: '2026-05-05T01:00:00.000Z',
            endTime: '2026-05-05T03:00:00.000Z',
            dueDate: '2026-05-06T10:00:00.000Z',
        })
        expect(task?.subtasks).toEqual([{ title: '准备提纲' }])
        expect(usePlanningSessionStore.getState().session).toMatchObject({
            projectId: 'project_1',
            lastEventSummary: '调整蓝图任务时间',
        })
    })

    it('adds, moves, and deletes blueprint tasks in the planning session only', () => {
        const store = usePlanningSessionStore.getState()
        store.startSession({
            workspaceId: 'workspace_1',
            blueprint: {
                ...baseBlueprint,
                phases: [
                    ...(baseBlueprint.phases ?? []),
                    { title: '交付', tasks: [] },
                ],
            },
        })

        store.addBlueprintTask(0, { title: '补充竞品分析' })
        store.moveBlueprintTask(0, 1, 1)
        store.deleteBlueprintTask(0, 0)

        const phases = usePlanningSessionStore.getState().session?.blueprint?.phases ?? []
        expect(phases[0]?.tasks).toEqual([])
        expect(phases[1]?.tasks?.[0]?.title).toBe('补充竞品分析')
    })

    it('marks applied sessions and then can clear them', () => {
        const store = usePlanningSessionStore.getState()
        store.startSession({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprint: baseBlueprint,
            applyMode: 'update_existing',
        })

        store.markApplied('project_2', '已写入')

        expect(usePlanningSessionStore.getState().session).toMatchObject({
            projectId: 'project_2',
            status: 'APPLIED',
            lastEventSummary: '已写入',
        })

        store.clearSession()
        expect(usePlanningSessionStore.getState().session).toBeNull()
    })
})
