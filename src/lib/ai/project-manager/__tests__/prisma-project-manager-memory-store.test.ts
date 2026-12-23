import { beforeEach, describe, expect, it, vi } from 'vitest'

const findManyMock = vi.hoisted(() => vi.fn())
const findFirstMock = vi.hoisted(() => vi.fn())
const createMock = vi.hoisted(() => vi.fn())
const updateMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => ({
    prisma: {
        projectManagerMemory: {
            findFirst: findFirstMock,
            findMany: findManyMock,
            create: createMock,
            update: updateMock,
        },
    },
}))

import {
    createProjectManagerMemory,
    formatProjectManagerMemoriesForPrompt,
    getProjectManagerMemoryPrompt,
    listProjectManagerMemories,
    PROJECT_MANAGER_MEMORY_TYPES,
} from '../prisma-project-manager-memory-store'

describe('prisma-project-manager-memory-store', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        findFirstMock.mockResolvedValue(null)
    })

    it('creates a structured project manager memory', async () => {
        createMock.mockResolvedValue({
            id: 'memory_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            phaseId: null,
            taskId: null,
            scopeType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
            scopeRefId: 'project_1',
            status: 'ACTIVE',
            summary: '确认采用两阶段交付',
            memoryPayload: {
                memoryType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
                title: '两阶段交付',
                content: '用户确认先交付 MVP，再补齐自动化验收。',
                importance: 5,
                confidence: 0.95,
                sourceType: 'USER_CONFIRMED',
                sourceId: 'session_1',
                evidence: {
                    quote: '先做 MVP',
                },
            },
            createdById: 'user_1',
            createdAt: new Date('2026-05-12T00:00:00.000Z'),
            updatedAt: new Date('2026-05-12T00:00:00.000Z'),
        })

        const memory = await createProjectManagerMemory({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            memoryType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
            title: '两阶段交付',
            content: '用户确认先交付 MVP，再补齐自动化验收。',
            summary: '确认采用两阶段交付',
            importance: 5,
            confidence: 0.95,
            sourceType: 'USER_CONFIRMED',
            sourceId: 'session_1',
            evidence: {
                quote: '先做 MVP',
            },
            createdById: 'user_1',
        })

        expect(createMock).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                scopeType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
                scopeRefId: 'project_1',
                status: 'ACTIVE',
                summary: '确认采用两阶段交付',
                createdById: 'user_1',
                memoryPayload: expect.objectContaining({
                    memoryType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
                    title: '两阶段交付',
                    content: '用户确认先交付 MVP，再补齐自动化验收。',
                    importance: 5,
                    confidence: 0.95,
                    sourceType: 'USER_CONFIRMED',
                }),
            }),
        }))
        expect(memory).toEqual(expect.objectContaining({
            id: 'memory_1',
            memoryType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
            title: '两阶段交付',
            content: '用户确认先交付 MVP，再补齐自动化验收。',
            confidence: 0.95,
        }))
    })

    it('updates an existing active memory with the same project, type and title', async () => {
        findFirstMock.mockResolvedValue({ id: 'memory_existing' })
        updateMock.mockResolvedValue({
            id: 'memory_existing',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            phaseId: null,
            taskId: null,
            scopeType: PROJECT_MANAGER_MEMORY_TYPES.RISK,
            scopeRefId: 'project_1',
            status: 'ACTIVE',
            summary: '接口延期风险更新',
            memoryPayload: {
                memoryType: PROJECT_MANAGER_MEMORY_TYPES.RISK,
                title: '接口延期',
                content: '外部接口延期风险已升级，需要每日跟进。',
                importance: 5,
                confidence: 0.9,
                sourceType: 'PROJECT_UPDATE',
                sourceId: 'update_2',
                evidence: null,
            },
            createdById: 'user_1',
            createdAt: new Date('2026-05-12T00:00:00.000Z'),
            updatedAt: new Date('2026-05-12T02:00:00.000Z'),
        })

        const memory = await createProjectManagerMemory({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            memoryType: PROJECT_MANAGER_MEMORY_TYPES.RISK,
            title: '接口延期',
            content: '外部接口延期风险已升级，需要每日跟进。',
            summary: '接口延期风险更新',
            importance: 5,
            confidence: 0.9,
            sourceType: 'PROJECT_UPDATE',
            sourceId: 'update_2',
            createdById: 'user_1',
        })

        expect(findFirstMock).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                scopeType: PROJECT_MANAGER_MEMORY_TYPES.RISK,
                memoryPayload: {
                    path: ['title'],
                    equals: '接口延期',
                },
            }),
        }))
        expect(createMock).not.toHaveBeenCalled()
        expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: 'memory_existing' },
            data: expect.objectContaining({
                summary: '接口延期风险更新',
                memoryPayload: expect.objectContaining({
                    title: '接口延期',
                    content: '外部接口延期风险已升级，需要每日跟进。',
                }),
            }),
        }))
        expect(memory).toEqual(expect.objectContaining({
            id: 'memory_existing',
            content: '外部接口延期风险已升级，需要每日跟进。',
        }))
    })

    it('lists active project memories with workspace-level fallback', async () => {
        findManyMock.mockResolvedValue([
            {
                id: 'memory_risk',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                phaseId: null,
                taskId: null,
                scopeType: PROJECT_MANAGER_MEMORY_TYPES.RISK,
                scopeRefId: 'project_1',
                status: 'ACTIVE',
                summary: '外部接口存在延期风险',
                memoryPayload: {
                    memoryType: PROJECT_MANAGER_MEMORY_TYPES.RISK,
                    title: '接口延期',
                    content: '外部接口未锁定交付时间，需要每周跟进。',
                    importance: 4,
                    confidence: 0.8,
                    sourceType: 'PROJECT_UPDATE',
                    sourceId: 'update_1',
                },
                createdById: 'user_1',
                createdAt: new Date('2026-05-12T00:00:00.000Z'),
                updatedAt: new Date('2026-05-12T01:00:00.000Z'),
            },
        ])

        const memories = await listProjectManagerMemories({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            memoryTypes: [PROJECT_MANAGER_MEMORY_TYPES.RISK],
            limit: 5,
        })

        expect(findManyMock).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({
                workspaceId: 'workspace_1',
                status: 'ACTIVE',
                scopeType: { in: [PROJECT_MANAGER_MEMORY_TYPES.RISK] },
                OR: [
                    { projectId: 'project_1' },
                    { projectId: null, scopeRefId: 'workspace_1' },
                ],
            }),
            take: 5,
        }))
        expect(memories).toEqual([
            expect.objectContaining({
                id: 'memory_risk',
                memoryType: PROJECT_MANAGER_MEMORY_TYPES.RISK,
                title: '接口延期',
            }),
        ])
    })

    it('formats memories for project manager prompt injection', () => {
        const prompt = formatProjectManagerMemoriesForPrompt([
            {
                id: 'memory_decision',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                phaseId: null,
                taskId: null,
                memoryType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
                scopeType: PROJECT_MANAGER_MEMORY_TYPES.DECISION,
                scopeRefId: 'project_1',
                status: 'ACTIVE',
                title: '两阶段交付',
                content: '用户确认先交付 MVP，再补齐自动化验收。',
                summary: '确认采用两阶段交付',
                importance: 5,
                confidence: 0.95,
                sourceType: 'USER_CONFIRMED',
                sourceId: 'session_1',
                evidence: null,
                createdById: 'user_1',
                createdAt: '2026-05-12T00:00:00.000Z',
                updatedAt: '2026-05-12T00:00:00.000Z',
            },
        ])

        expect(prompt).toContain('## AI 项目经理项目工作记忆')
        expect(prompt).toContain('[决策] 两阶段交付')
        expect(prompt).toContain('来源：USER_CONFIRMED/session_1')
        expect(prompt).toContain('不能替代项目、阶段、任务等真实业务数据')
    })

    it('builds project manager memory prompt from store results', async () => {
        findManyMock.mockResolvedValue([
            {
                id: 'memory_goal',
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                phaseId: null,
                taskId: null,
                scopeType: PROJECT_MANAGER_MEMORY_TYPES.GOAL,
                scopeRefId: 'project_1',
                status: 'ACTIVE',
                summary: '先完成上线闭环',
                memoryPayload: {
                    memoryType: PROJECT_MANAGER_MEMORY_TYPES.GOAL,
                    title: '上线闭环',
                    content: '项目目标是先完成从规划到执行的上线闭环。',
                    importance: 5,
                    confidence: 0.9,
                    sourceType: 'PROJECT_PLANNING',
                    sourceId: null,
                },
                createdById: 'user_1',
                createdAt: new Date('2026-05-12T00:00:00.000Z'),
                updatedAt: new Date('2026-05-12T00:00:00.000Z'),
            },
        ])

        const prompt = await getProjectManagerMemoryPrompt({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
        })

        expect(prompt).toContain('[目标] 上线闭环')
        expect(findManyMock).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({
                workspaceId: 'workspace_1',
                status: 'ACTIVE',
            }),
        }))
    })
})
