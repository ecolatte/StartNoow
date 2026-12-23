import { describe, expect, it } from 'vitest'

import { buildNestedTaskDetailUrl, buildTaskDetailBreadcrumbItems } from '@/lib/navigation/task-detail'

describe('buildTaskDetailBreadcrumbItems', () => {
    it('inserts the parent task between the return trail and the current subtask', () => {
        const returnTrail = [
            { label: '项目', href: '/dashboard?view=projects' },
            { label: '增长项目', href: '/dashboard?view=project&id=project-1&tab=tasks' },
        ]
        const searchParams = new URLSearchParams({
            view: 'task-detail',
            id: 'subtask-1',
            returnTrail: JSON.stringify(returnTrail),
        })

        const breadcrumbItems = buildTaskDetailBreadcrumbItems(searchParams, {
            title: '补充埋点字段',
            parent: {
                id: 'task-1',
                title: '搭建事件采集',
            },
        })

        expect(breadcrumbItems).toEqual([
            ...returnTrail,
            {
                label: '搭建事件采集',
                href: buildNestedTaskDetailUrl('task-1', searchParams),
            },
            { label: '补充埋点字段' },
        ])
    })

    it('falls back to the task list breadcrumb for root tasks', () => {
        const searchParams = new URLSearchParams({
            view: 'task-detail',
            id: 'task-1',
        })

        const breadcrumbItems = buildTaskDetailBreadcrumbItems(searchParams, {
            title: '整理需求池',
            parent: null,
        })

        expect(breadcrumbItems).toEqual([
            { label: '任务', href: '/dashboard?view=my-tasks' },
            { label: '整理需求池' },
        ])
    })

    it('does not duplicate the parent task when it is already the last return trail item', () => {
        const searchParams = new URLSearchParams({
            view: 'task-detail',
            id: 'subtask-1',
        })
        const parentHref = buildNestedTaskDetailUrl('task-1', searchParams)
        searchParams.set('returnTrail', JSON.stringify([
            { label: '搭建事件采集', href: parentHref },
        ]))

        const breadcrumbItems = buildTaskDetailBreadcrumbItems(searchParams, {
            title: '补充埋点字段',
            parent: {
                id: 'task-1',
                title: '搭建事件采集',
            },
        })

        expect(breadcrumbItems).toEqual([
            { label: '搭建事件采集', href: parentHref },
            { label: '补充埋点字段' },
        ])
    })
})
