type SearchParamsLike = {
    get(name: string): string | null
    toString(): string
}

export interface TaskDetailReturnTrailItem {
    label: string
    href: string
}

export interface TaskDetailBreadcrumbItem {
    label: string
    href?: string
}

export interface TaskDetailBreadcrumbTaskContext {
    title?: string | null
    parent?: { id: string; title: string } | null
}

export interface TaskDetailNavigationOptions {
    taskId: string
    returnTrail?: TaskDetailReturnTrailItem[]
    returnLabel?: string
    returnHref?: string
    returnDepth?: number
    source?: 'project'
    sourceProjectId?: string
    sourceProjectName?: string
    sourceTab?: string
    fromStarred?: boolean
}

const RETURN_TRAIL_PARAM = 'returnTrail'

function decodeMaybeEncodedValue(value: string | null): string | null {
    if (!value) return null

    try {
        return decodeURIComponent(value)
    } catch {
        return value
    }
}

function normalizeReturnTrail(trail: TaskDetailReturnTrailItem[]): TaskDetailReturnTrailItem[] {
    return trail.filter(
        (item) =>
            typeof item.label === 'string' &&
            item.label.trim().length > 0 &&
            typeof item.href === 'string' &&
            item.href.trim().length > 0
    )
}

function isTaskDetailHrefForTask(href: string | undefined, taskId: string): boolean {
    if (!href) {
        return false
    }

    try {
        const url = new URL(href, 'http://localhost')
        return url.pathname === '/dashboard'
            && url.searchParams.get('view') === 'task-detail'
            && url.searchParams.get('id') === taskId
    } catch {
        return false
    }
}

function getLegacyReturnTrail(searchParams: SearchParamsLike): TaskDetailReturnTrailItem[] {
    const source = searchParams.get('source')
    const sourceProjectId = searchParams.get('sourceProjectId')
    if (source === 'project' && sourceProjectId) {
        const fromStarred = searchParams.get('fromStarred') === 'true'
        const projectHref = buildLegacyProjectReturnHref(searchParams)
        if (!projectHref) {
            return []
        }

        const projectName = decodeMaybeEncodedValue(searchParams.get('sourceProjectName')) || '项目'
        const items: TaskDetailReturnTrailItem[] = []

        if (!fromStarred) {
            items.push({ label: '项目', href: '/dashboard?view=projects' })
        }

        items.push({ label: projectName, href: projectHref })

        return items
    }

    const legacyLabel = searchParams.get('returnLabel')
    const legacyHref = searchParams.get('returnHref')

    if (legacyLabel && legacyHref) {
        return [{ label: legacyLabel, href: legacyHref }]
    }

    return []
}

export function buildProjectTaskReturnTrail({
    projectName,
    projectHref,
    fromStarred = false,
}: {
    projectName?: string | null
    projectHref: string
    fromStarred?: boolean
}): TaskDetailReturnTrailItem[] {
    const items: TaskDetailReturnTrailItem[] = []

    if (!fromStarred) {
        items.push({ label: '项目', href: '/dashboard?view=projects' })
    }

    items.push({
        label: projectName?.trim() || '项目',
        href: projectHref,
    })

    return items
}

export function getTaskDetailReturnTrail(searchParams: SearchParamsLike): TaskDetailReturnTrailItem[] {
    const rawValue = searchParams.get(RETURN_TRAIL_PARAM)
    if (rawValue) {
        try {
            const parsed = JSON.parse(rawValue)
            if (Array.isArray(parsed)) {
                const trail = normalizeReturnTrail(parsed as TaskDetailReturnTrailItem[])
                if (trail.length > 0) {
                    return trail
                }
            }
        } catch {
            // Ignore malformed returnTrail values and fall back to legacy params.
        }
    }

    return getLegacyReturnTrail(searchParams)
}

export function getTaskDetailBackHref(searchParams: SearchParamsLike): string | null {
    const returnTrail = getTaskDetailReturnTrail(searchParams)
    if (returnTrail.length > 0) {
        return returnTrail[returnTrail.length - 1]?.href ?? null
    }

    return buildLegacyProjectReturnHref(searchParams)
}

export function buildTaskDetailBreadcrumbItems(
    searchParams: SearchParamsLike,
    task?: TaskDetailBreadcrumbTaskContext | null
): TaskDetailBreadcrumbItem[] {
    const returnTrail = getTaskDetailReturnTrail(searchParams)
    const items: TaskDetailBreadcrumbItem[] = returnTrail.length > 0
        ? returnTrail.map((item) => ({ label: item.label, href: item.href }))
        : [{ label: '任务', href: '/dashboard?view=my-tasks' }]

    if (task?.parent?.id && task.parent.title) {
        const parentItem: TaskDetailBreadcrumbItem = {
            label: task.parent.title,
            href: buildNestedTaskDetailUrl(task.parent.id, searchParams),
        }
        const lastItem = items[items.length - 1]
        const alreadyPointsToParentTask = lastItem?.label === parentItem.label
            && isTaskDetailHrefForTask(lastItem.href, task.parent.id)

        if (!alreadyPointsToParentTask) {
            items.push(parentItem)
        }
    }

    if (task?.title) {
        items.push({ label: task.title })
    }

    return items
}

export function buildTaskDetailUrl({
    taskId,
    returnTrail,
    returnLabel,
    returnHref,
    returnDepth = 1,
    source,
    sourceProjectId,
    sourceProjectName,
    sourceTab,
    fromStarred,
}: TaskDetailNavigationOptions): string {
    const params = new URLSearchParams({
        view: 'task-detail',
        id: taskId,
    })

    const normalizedReturnTrail = normalizeReturnTrail(
        returnTrail && returnTrail.length > 0
            ? returnTrail
            : returnLabel && returnHref
                ? [{ label: returnLabel, href: returnHref }]
                : []
    )

    if (normalizedReturnTrail.length > 0) {
        params.set(RETURN_TRAIL_PARAM, JSON.stringify(normalizedReturnTrail))
    }

    if (returnLabel) {
        params.set('returnLabel', returnLabel)
    }

    if (returnHref) {
        params.set('returnHref', returnHref)
    }

    if (returnLabel || returnHref) {
        params.set('returnDepth', String(Math.max(1, returnDepth)))
    }

    if (source === 'project' && sourceProjectId) {
        params.set('source', 'project')
        params.set('sourceProjectId', sourceProjectId)
        if (sourceProjectName) {
            params.set('sourceProjectName', sourceProjectName)
        }
        if (sourceTab) {
            params.set('sourceTab', sourceTab)
        }
        if (fromStarred) {
            params.set('fromStarred', 'true')
        }
    }

    return `/dashboard?${params.toString()}`
}

export function buildNestedTaskDetailUrl(taskId: string, searchParams: SearchParamsLike): string {
    const params = new URLSearchParams(searchParams.toString())
    params.set('view', 'task-detail')
    params.set('id', taskId)

    const returnTrail = getTaskDetailReturnTrail(searchParams)
    if (returnTrail.length > 0) {
        params.set(RETURN_TRAIL_PARAM, JSON.stringify(returnTrail))
    }

    return `/dashboard?${params.toString()}`
}

export function buildLegacyProjectReturnHref(searchParams: SearchParamsLike): string | null {
    const source = searchParams.get('source')
    const sourceProjectId = searchParams.get('sourceProjectId')

    if (source !== 'project' || !sourceProjectId) {
        return null
    }

    const sourceTab = searchParams.get('sourceTab')
    const fromStarred = searchParams.get('fromStarred')
    const projectIdParam = fromStarred ? 'projectId' : 'id'

    return `/dashboard?view=project&${projectIdParam}=${sourceProjectId}${sourceTab ? `&tab=${sourceTab}` : ''}`
}
