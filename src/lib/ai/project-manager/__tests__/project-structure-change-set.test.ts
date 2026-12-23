import { describe, expect, it } from 'vitest'
import { buildProjectStructureSyncPlan, type ExistingProjectStructureSnapshot } from '../project-structure-change-set'

describe('project-structure-change-set', () => {
    it('builds update, move, create, and delete operations for phased project changes', () => {
        const existing: ExistingProjectStructureSnapshot = {
            projectId: 'project_1',
            phases: [
                {
                    id: 'phase_1',
                    name: 'Discovery',
                    order: 0,
                    startDate: null,
                    endDate: null,
                    tasks: [
                        {
                            id: 'task_1',
                            title: 'Draft spec',
                            description: 'v1',
                            priority: 'MEDIUM',
                            startTime: null,
                            endTime: null,
                            dueDate: null,
                            order: 0,
                            phaseId: 'phase_1',
                            parentId: null,
                            number: 1,
                            subtasks: [
                                {
                                    id: 'subtask_1',
                                    title: 'List edge cases',
                                    description: null,
                                    priority: 'NONE',
                                    startTime: null,
                                    endTime: null,
                                    dueDate: null,
                                    order: 0,
                                    phaseId: 'phase_1',
                                    parentId: 'task_1',
                                    number: 2,
                                    subtasks: [],
                                },
                            ],
                        },
                        {
                            id: 'task_2',
                            title: 'Build API',
                            description: null,
                            priority: 'HIGH',
                            startTime: null,
                            endTime: null,
                            dueDate: null,
                            order: 1,
                            phaseId: 'phase_1',
                            parentId: null,
                            number: 3,
                            subtasks: [],
                        },
                    ],
                },
                {
                    id: 'phase_2',
                    name: 'Delivery',
                    order: 1,
                    startDate: null,
                    endDate: null,
                    tasks: [
                        {
                            id: 'task_3',
                            title: 'Implement UI',
                            description: null,
                            priority: 'MEDIUM',
                            startTime: null,
                            endTime: null,
                            dueDate: null,
                            order: 0,
                            phaseId: 'phase_2',
                            parentId: null,
                            number: 4,
                            subtasks: [
                                {
                                    id: 'subtask_2',
                                    title: 'Write tests',
                                    description: null,
                                    priority: 'NONE',
                                    startTime: null,
                                    endTime: null,
                                    dueDate: null,
                                    order: 0,
                                    phaseId: 'phase_2',
                                    parentId: 'task_3',
                                    number: 5,
                                    subtasks: [],
                                },
                            ],
                        },
                    ],
                },
            ],
            unphasedTasks: [],
        }

        const plan = buildProjectStructureSyncPlan(existing, {
            name: 'StartNoow Runtime',
            phases: [
                {
                    title: 'Discovery & Scope',
                    tasks: [
                        {
                            title: 'Draft spec v2',
                            description: 'v2',
                            priority: 'HIGH',
                            subtasks: [
                                { title: 'List edge cases' },
                                { title: 'Review assumptions' },
                            ],
                        },
                        {
                            title: 'Implement UI',
                            priority: 'MEDIUM',
                            subtasks: [],
                        },
                    ],
                },
                {
                    title: 'Release',
                    tasks: [
                        {
                            title: 'QA handoff',
                            priority: 'LOW',
                            subtasks: [],
                        },
                    ],
                },
            ],
        })

        expect(plan.summary).toContain('更新 2 个阶段')
        expect(plan.summary).toContain('新增 1 个任务')
        expect(plan.summary).toContain('更新 1 个任务')
        expect(plan.summary).toContain('移动 1 个任务')
        expect(plan.summary).toContain('删除 1 个任务')
        expect(plan.summary).toContain('新增 1 个子任务')
        expect(plan.summary).toContain('删除 1 个子任务')

        expect(plan.stats).toEqual({
            phases: {
                created: 0,
                updated: 2,
                moved: 0,
                deleted: 0,
            },
            tasks: {
                created: 1,
                updated: 1,
                moved: 1,
                deleted: 1,
            },
            subtasks: {
                created: 1,
                updated: 0,
                moved: 0,
                deleted: 1,
            },
        })

        expect(plan.rootTaskMatches.map((match) => [match.existing.id, match.target.title])).toEqual(
            expect.arrayContaining([
                ['task_1', 'Draft spec v2'],
                ['task_3', 'Implement UI'],
            ])
        )
        expect(plan.rootTaskCreates.map((task) => task.title)).toEqual(['QA handoff'])
        expect(plan.rootTaskDeletes.map((task) => task.id)).toEqual(['task_2'])
        expect(plan.subtaskCreates.map((task) => task.title)).toEqual(['Review assumptions'])
        expect(plan.subtaskDeletes.map((task) => task.id)).toEqual(['subtask_2'])
    })

    it('returns an empty change summary when the blueprint structure is unchanged', () => {
        const existing: ExistingProjectStructureSnapshot = {
            projectId: 'project_1',
            phases: [
                {
                    id: 'phase_1',
                    name: 'Discovery',
                    order: 0,
                    startDate: null,
                    endDate: null,
                    tasks: [
                        {
                            id: 'task_1',
                            title: 'Draft spec',
                            description: null,
                            priority: 'MEDIUM',
                            startTime: null,
                            endTime: null,
                            dueDate: null,
                            order: 0,
                            phaseId: 'phase_1',
                            parentId: null,
                            number: 1,
                            subtasks: [],
                        },
                    ],
                },
            ],
            unphasedTasks: [],
        }

        const plan = buildProjectStructureSyncPlan(existing, {
            name: 'StartNoow Runtime',
            phases: [
                {
                    title: 'Discovery',
                    tasks: [
                        {
                            title: 'Draft spec',
                            priority: 'MEDIUM',
                            subtasks: [],
                        },
                    ],
                },
            ],
        })

        expect(plan.summary).toBe('结构无变化')
        expect(plan.payload.operations).toEqual([])
        expect(plan.stats).toEqual({
            phases: {
                created: 0,
                updated: 0,
                moved: 0,
                deleted: 0,
            },
            tasks: {
                created: 0,
                updated: 0,
                moved: 0,
                deleted: 0,
            },
            subtasks: {
                created: 0,
                updated: 0,
                moved: 0,
                deleted: 0,
            },
        })
    })
})
