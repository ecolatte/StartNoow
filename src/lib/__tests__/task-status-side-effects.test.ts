import { beforeEach, describe, expect, it, vi } from 'vitest'

const taskFindManyMock = vi.hoisted(() => vi.fn())
const taskUpdateMock = vi.hoisted(() => vi.fn())
const taskActivityCreateMock = vi.hoisted(() => vi.fn())
const projectPhaseFindUniqueMock = vi.hoisted(() => vi.fn())
const projectPhaseUpdateMock = vi.hoisted(() => vi.fn())
const projectUpdateCreateMock = vi.hoisted(() => vi.fn())
const projectActivityCreateMock = vi.hoisted(() => vi.fn())
const emitTaskStatusChangedMock = vi.hoisted(() => vi.fn())
const emitPhaseUpdatedMock = vi.hoisted(() => vi.fn())
const emitProjectUpdatePostedMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => ({
    prisma: {
        task: {
            findMany: taskFindManyMock,
            update: taskUpdateMock,
        },
        taskActivity: {
            create: taskActivityCreateMock,
        },
        projectPhase: {
            findUnique: projectPhaseFindUniqueMock,
            update: projectPhaseUpdateMock,
        },
        projectUpdate: {
            create: projectUpdateCreateMock,
        },
        projectActivity: {
            create: projectActivityCreateMock,
        },
    },
}))

vi.mock('@/lib/realtime/emitter', () => ({
    emitTaskStatusChanged: emitTaskStatusChangedMock,
    emitPhaseUpdated: emitPhaseUpdatedMock,
    emitProjectUpdatePosted: emitProjectUpdatePostedMock,
}))

vi.mock('ai', () => ({
    generateText: vi.fn(),
}))

vi.mock('@/lib/ai/config', () => ({
    createModelInstance: vi.fn(),
}))

import { ACTIVITY_ACTIONS } from '@/lib/constants/task-constants'
import { applyTaskStatusSideEffects } from '../task-status-side-effects'

describe('task status side effects', () => {
    beforeEach(() => {
        taskFindManyMock.mockReset()
        taskUpdateMock.mockReset()
        taskActivityCreateMock.mockReset()
        projectPhaseFindUniqueMock.mockReset()
        projectPhaseUpdateMock.mockReset()
        projectUpdateCreateMock.mockReset()
        projectActivityCreateMock.mockReset()
        emitTaskStatusChangedMock.mockReset()
        emitPhaseUpdatedMock.mockReset()
        emitProjectUpdatePostedMock.mockReset()
        delete process.env.DASHSCOPE_API_KEY
        delete process.env.QWEN_API_KEY
        delete process.env.DEEPSEEK_API_KEY
        delete process.env.OPENAI_API_KEY

        taskActivityCreateMock.mockResolvedValue({ id: 'activity_1' })
        projectActivityCreateMock.mockResolvedValue({ id: 'project_activity_1' })
        emitTaskStatusChangedMock.mockResolvedValue(undefined)
        emitPhaseUpdatedMock.mockResolvedValue(undefined)
        emitProjectUpdatePostedMock.mockResolvedValue(undefined)
        projectUpdateCreateMock.mockResolvedValue({ id: 'update_1' })
        projectPhaseUpdateMock.mockResolvedValue({
            id: 'phase_1',
            name: '交付',
            projectId: 'project_1',
            status: 'COMPLETED',
        })
    })

    it('auto-completes a parent task when all active subtasks are done', async () => {
        taskFindManyMock
            .mockResolvedValueOnce([{
                id: 'parent_1',
                status: 'TODO',
                projectId: 'project_1',
                workspaceId: 'workspace_1',
                subtasks: [
                    { id: 'sub_1', status: 'DONE' },
                    { id: 'sub_2', status: 'DONE' },
                ],
            }])
            .mockResolvedValueOnce([])

        taskUpdateMock.mockResolvedValue({
            id: 'parent_1',
            title: '父任务',
            status: 'DONE',
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            parentId: null,
            phaseId: 'phase_1',
        })

        await applyTaskStatusSideEffects({
            actorId: 'user_1',
            actorName: 'Alan',
            tasks: [{
                id: 'sub_2',
                title: '子任务',
                status: 'DONE',
                projectId: 'project_1',
                workspaceId: 'workspace_1',
                parentId: 'parent_1',
                phaseId: 'phase_1',
            }],
        })

        expect(taskUpdateMock).toHaveBeenCalledWith({
            where: { id: 'parent_1' },
            data: { status: 'DONE' },
            select: {
                id: true,
                title: true,
                status: true,
                projectId: true,
                workspaceId: true,
                parentId: true,
                phaseId: true,
            },
        })
        expect(taskActivityCreateMock).toHaveBeenCalledWith({
            data: {
                taskId: 'parent_1',
                userId: 'user_1',
                action: ACTIVITY_ACTIONS.STATUS_CHANGED,
                field: 'status',
                oldValue: '待办',
                newValue: '已完成',
            },
        })
        expect(emitTaskStatusChangedMock).toHaveBeenCalledWith(
            'parent_1',
            'project_1',
            'workspace_1',
            'user_1',
            'Alan',
            'TODO',
            'DONE',
            expect.objectContaining({ db: expect.any(Object) })
        )
    })

    it('posts a phase completion update only when every active phase task is done', async () => {
        taskFindManyMock.mockResolvedValueOnce([
            {
                id: 'task_1',
                title: '完成验收',
                status: 'DONE',
                priority: 'NONE',
                dueDate: null,
                parentId: null,
            },
        ])
        projectPhaseFindUniqueMock.mockResolvedValue({
            id: 'phase_1',
            name: '交付',
            projectId: 'project_1',
            status: 'IN_PROGRESS',
            project: {
                id: 'project_1',
                name: 'Apollo',
                health: 'ON_TRACK',
                workspaceId: 'workspace_1',
            },
        })

        await applyTaskStatusSideEffects({
            actorId: 'user_1',
            actorName: 'Alan',
            tasks: [{
                id: 'task_1',
                title: '完成验收',
                status: 'DONE',
                projectId: 'project_1',
                workspaceId: 'workspace_1',
                parentId: null,
                phaseId: 'phase_1',
            }],
        })

        expect(projectPhaseUpdateMock).toHaveBeenCalledWith({
            where: { id: 'phase_1' },
            data: { status: 'COMPLETED' },
        })
        expect(projectUpdateCreateMock).toHaveBeenCalledWith({
            data: expect.objectContaining({
                projectId: 'project_1',
                authorId: 'user_1',
                health: 'ON_TRACK',
                content: expect.stringContaining('交付阶段已完成'),
            }),
        })
        expect(emitPhaseUpdatedMock).toHaveBeenCalledWith(
            'phase_1',
            'project_1',
            'user_1',
            'Alan',
            '交付',
            expect.objectContaining({ db: expect.any(Object) })
        )
        expect(emitProjectUpdatePostedMock).toHaveBeenCalledWith(
            'project_1',
            'update_1',
            'user_1',
            'Alan',
            'ON_TRACK',
            expect.objectContaining({ db: expect.any(Object) })
        )
    })
})
