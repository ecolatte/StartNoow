import { describe, expect, it } from 'vitest'
import {
    EXECUTION_BOARD_FILTER_ALL,
    EXECUTION_BOARD_FILTER_INBOX_PROJECT,
    EXECUTION_BOARD_FILTER_UNASSIGNED_EMPLOYEE,
    EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY,
    buildExecutionBoardEmployeeOptions,
    buildExecutionBoardEmployeeStats,
    buildExecutionBoardProjectOptions,
    buildExecutionBoardRepositoryOptions,
    buildExecutionBoardStatusOptions,
    buildFilteredExecutionBoardRepositoryStats,
    computeExecutionBoardOverview,
    describeExecutionBoardRepository,
    filterExecutionBoardItems,
    flattenExecutionBoardLanes,
    rebuildExecutionBoardLanes,
    type ExecutionBoardLaneLike,
} from '../execution-board-filters'

type SampleCard = {
    id: string
    title: string
    projectId: string | null
    projectName: string
    projectColor: string | null
    repositoryId: string | null
    repositoryName: string
    repositoryProvider: string | null
    aiEmployeeId: string | null
    aiEmployeeName: string
    finishedAt: string | null
}

const sampleLanes: Array<ExecutionBoardLaneLike<SampleCard>> = [
    {
        id: 'WAITING_LOCAL_PICKUP',
        label: '待本地执行',
        count: 1,
        items: [
            {
                id: 'task_waiting',
                title: '等待本地领取',
                projectId: 'project_runtime',
                projectName: 'Runtime',
                projectColor: '#111827',
                repositoryId: 'repo_web',
                repositoryName: 'startnoow-web',
                repositoryProvider: 'github',
                aiEmployeeId: 'employee_dev',
                aiEmployeeName: '开发员工',
                finishedAt: null,
            },
        ],
    },
    {
        id: 'ACTIVE',
        label: '执行中',
        count: 1,
        items: [
            {
                id: 'task_active',
                title: '继续补 MCP',
                projectId: null,
                projectName: '收件箱',
                projectColor: null,
                repositoryId: 'repo_web',
                repositoryName: 'startnoow-web',
                repositoryProvider: 'github',
                aiEmployeeId: 'employee_dev',
                aiEmployeeName: '开发员工',
                finishedAt: null,
            },
        ],
    },
    {
        id: 'BLOCKED',
        label: '已阻塞',
        count: 1,
        items: [
            {
                id: 'task_blocked',
                title: '等待仓库权限',
                projectId: 'project_mcp',
                projectName: 'MCP',
                projectColor: '#2563EB',
                repositoryId: 'repo_ops',
                repositoryName: 'infra',
                repositoryProvider: 'gitlab',
                aiEmployeeId: 'employee_ops',
                aiEmployeeName: '运维员工',
                finishedAt: null,
            },
        ],
    },
    {
        id: 'COMPLETED',
        label: '已完成',
        count: 2,
        items: [
            {
                id: 'task_review',
                title: '等待审阅',
                projectId: 'project_mcp',
                projectName: 'MCP',
                projectColor: '#2563EB',
                repositoryId: null,
                repositoryName: '未绑定仓库',
                repositoryProvider: null,
                aiEmployeeId: 'employee_dev',
                aiEmployeeName: '开发员工',
                finishedAt: '2026-04-19T02:00:00.000Z',
            },
            {
                id: 'task_done_old',
                title: '昨日完成',
                projectId: 'project_runtime',
                projectName: 'Runtime',
                projectColor: '#111827',
                repositoryId: 'repo_ops',
                repositoryName: 'infra',
                repositoryProvider: 'gitlab',
                aiEmployeeId: 'employee_ops',
                aiEmployeeName: '运维员工',
                finishedAt: '2026-04-18T02:00:00.000Z',
            },
        ],
    },
    {
        id: 'CANCELED',
        label: '已取消',
        count: 1,
        items: [
            {
                id: 'task_canceled',
                title: '取消执行',
                projectId: null,
                projectName: '收件箱',
                projectColor: null,
                repositoryId: null,
                repositoryName: '未绑定仓库',
                repositoryProvider: null,
                aiEmployeeId: null,
                aiEmployeeName: '未分配智能成员',
                finishedAt: null,
            },
        ],
    },
    {
        id: 'FAILED',
        label: '已失败',
        count: 0,
        items: [],
    },
]

describe('execution-board-filters', () => {
    it('builds filter options from flattened lanes', () => {
        const items = flattenExecutionBoardLanes(sampleLanes)

        expect(buildExecutionBoardStatusOptions(sampleLanes)).toEqual([
            { value: 'WAITING_LOCAL_PICKUP', label: '待本地执行' },
            { value: 'ACTIVE', label: '执行中' },
            { value: 'BLOCKED', label: '已阻塞' },
            { value: 'COMPLETED', label: '已完成' },
            { value: 'CANCELED', label: '已取消' },
            { value: 'FAILED', label: '已失败' },
        ])

        expect(buildExecutionBoardEmployeeOptions(items)).toEqual([
            { value: 'employee_dev', label: '开发员工' },
            { value: 'employee_ops', label: '运维员工' },
            { value: EXECUTION_BOARD_FILTER_UNASSIGNED_EMPLOYEE, label: '未分配智能成员' },
        ])

        expect(buildExecutionBoardProjectOptions(items)).toEqual([
            { value: 'project_mcp', label: 'MCP' },
            { value: 'project_runtime', label: 'Runtime' },
            { value: EXECUTION_BOARD_FILTER_INBOX_PROJECT, label: '收件箱' },
        ])

        expect(buildExecutionBoardRepositoryOptions(items)).toEqual([
            { value: 'repo_web', label: 'GITHUB / startnoow-web' },
            { value: 'repo_ops', label: 'GITLAB / infra' },
            { value: EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY, label: '未绑定仓库' },
        ])

        expect(describeExecutionBoardRepository('github', 'startnoow-web')).toBe('GITHUB / startnoow-web')
    })

    it('filters items and recomputes lanes and overview deterministically', () => {
        const items = flattenExecutionBoardLanes(sampleLanes)
        const filteredItems = filterExecutionBoardItems(items, {
            statusFilter: 'COMPLETED',
            employeeFilter: 'employee_dev',
            projectFilter: 'project_mcp',
            repositoryFilter: EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY,
        })
        const filteredLanes = rebuildExecutionBoardLanes(sampleLanes, filteredItems)
        const overview = computeExecutionBoardOverview(
            filteredLanes,
            filteredItems,
            new Date('2026-04-19T12:00:00.000Z')
        )

        expect(filteredItems.map((item) => item.id)).toEqual(['task_review'])
        expect(filteredLanes.find((lane) => lane.id === 'COMPLETED')).toEqual({
            id: 'COMPLETED',
            label: '已完成',
            count: 1,
            items: [expect.objectContaining({ id: 'task_review', laneId: 'COMPLETED' })],
        })
        expect(overview).toEqual({
            waitingPickupCount: 0,
            activeCount: 0,
            blockedCount: 0,
            completedTodayCount: 1,
            trackedTaskCount: 1,
        })
    })

    it('recomputes employee and repository stats from the filtered card set', () => {
        const items = flattenExecutionBoardLanes(sampleLanes)
        const now = new Date('2026-04-19T12:00:00.000Z')

        expect(buildExecutionBoardEmployeeStats(items, now)).toEqual([
            {
                employeeId: 'employee_dev',
                employeeName: '开发员工',
                activeCount: 1,
                waitingPickupCount: 1,
                blockedCount: 0,
                completedTodayCount: 1,
            },
            {
                employeeId: 'employee_ops',
                employeeName: '运维员工',
                activeCount: 0,
                waitingPickupCount: 0,
                blockedCount: 1,
                completedTodayCount: 0,
            },
        ])

        const filteredItems = filterExecutionBoardItems(items, {
            statusFilter: EXECUTION_BOARD_FILTER_ALL,
            employeeFilter: EXECUTION_BOARD_FILTER_ALL,
            repositoryFilter: 'repo_web',
        })

        expect(buildFilteredExecutionBoardRepositoryStats(filteredItems, [
            {
                repositoryId: 'repo_web',
                repositoryName: 'startnoow-web',
                provider: 'github',
                defaultBranch: 'main',
                repositoryPathHint: 'apps/web',
                bindingStatus: 'ACTIVE',
                docSyncBindingCount: 3,
                syncedDocCount: 2,
                pendingSyncDocCount: 1,
                conflictedDocCount: 0,
                erroredDocCount: 0,
                taskCount: 2,
                waitingPickupCount: 1,
                activeCount: 1,
                blockedCount: 0,
                completedCount: 0,
                failedCount: 0,
                canceledCount: 0,
            },
            {
                repositoryId: 'repo_ops',
                repositoryName: 'infra',
                provider: 'gitlab',
                defaultBranch: 'main',
                repositoryPathHint: 'ops',
                bindingStatus: 'ACTIVE',
                docSyncBindingCount: 2,
                syncedDocCount: 1,
                pendingSyncDocCount: 0,
                conflictedDocCount: 1,
                erroredDocCount: 0,
                taskCount: 2,
                waitingPickupCount: 0,
                activeCount: 0,
                blockedCount: 1,
                completedCount: 1,
                failedCount: 0,
                canceledCount: 0,
            },
        ], 'repo_web')).toEqual([
            {
                repositoryId: 'repo_web',
                repositoryName: 'startnoow-web',
                provider: 'github',
                defaultBranch: 'main',
                repositoryPathHint: 'apps/web',
                bindingStatus: 'ACTIVE',
                docSyncBindingCount: 3,
                syncedDocCount: 2,
                pendingSyncDocCount: 1,
                conflictedDocCount: 0,
                erroredDocCount: 0,
                taskCount: 2,
                waitingPickupCount: 1,
                activeCount: 1,
                blockedCount: 0,
                completedCount: 0,
                failedCount: 0,
                canceledCount: 0,
            },
        ])
    })
})
