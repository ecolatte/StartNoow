'use client'

import * as React from 'react'
import useSWR, { mutate, preload } from 'swr'
import type { ProjectHealth, ProjectStatus } from '@prisma/client'
import type { TaskWithSubtasks } from '@/app/actions/task'

const PROJECT_OVERVIEW_STORAGE_VERSION = 1
const PROJECT_OVERVIEW_STORAGE_PREFIX = `startnoow:project-overview:v${PROJECT_OVERVIEW_STORAGE_VERSION}:`
const PROJECT_OVERVIEW_STORAGE_TTL_MS = 1000 * 60 * 60 * 24
const PROJECT_OVERVIEW_STORAGE_LIMIT = 8
const UNKNOWN_CACHE_USER_ID = '__unknown__'

// ============ Types ============

export interface ProjectBasicData {
    id: string
    name: string
    identifier?: string | null
    description: string | null
    status: ProjectStatus
    health: ProjectHealth
    startDate: Date | null
    endDate: Date | null
    createdAt: Date
    color?: string | null
    client?: { id: string; name: string } | null
    clientId?: string | null
    workspace?: { id: string; name: string } | null
    lead?: { id: string; name: string | null; avatarUrl: string | null } | null
    leadId?: string | null
    members?: { id: string; name: string | null; avatarUrl: string | null; role: string }[]
    labelIds?: string[]
}

export interface ProjectPhase {
    id: string
    name: string
    order: number
    status: string
    startDate: Date | null
    endDate: Date | null
    tasks: TaskWithSubtasks[]
}

export interface ProjectStructure {
    phases: ProjectPhase[]
    backlog: TaskWithSubtasks[]
    workspaceId: string | null
}

export interface ProjectOverview {
    project: ProjectBasicData & {
        _count?: {
            phases?: number
            documents?: number
        }
    }
    workspaceId: string | null
    currentUserId: string
    currentUserProjectRole: string | null
    taskStats: TaskStats
    phaseCount: number
    backlogTaskCount: number
    canStartProject: boolean
    permissions: {
        canReadProject: boolean
        canReadTasks: boolean
    }
}

export interface TaskStats {
    total: number
    done: number
    inProgress: number
    todo: number
    completionRate: number
}

interface StoredProjectOverview {
    cachedAt: number
    data: ProjectOverview
}

function normalizeCacheUserId(userId: string | null | undefined) {
    return userId || UNKNOWN_CACHE_USER_ID
}

function getProjectOverviewStorageKey(userId: string | null | undefined) {
    return `${PROJECT_OVERVIEW_STORAGE_PREFIX}${normalizeCacheUserId(userId)}`
}

function isProjectOverviewLike(value: unknown): value is ProjectOverview {
    if (!value || typeof value !== 'object') return false
    const overview = value as Partial<ProjectOverview>
    return Boolean(
        overview.project &&
        typeof overview.project === 'object' &&
        typeof overview.project.id === 'string' &&
        typeof overview.project.name === 'string'
    )
}

function readStoredProjectOverviews(userId: string | null | undefined): Record<string, StoredProjectOverview> {
    if (typeof window === 'undefined') return {}

    try {
        const raw = window.localStorage.getItem(getProjectOverviewStorageKey(userId))
        if (!raw) return {}

        const parsed = JSON.parse(raw) as Record<string, StoredProjectOverview>
        const now = Date.now()
        const validEntries = Object.entries(parsed).filter(([, entry]) => {
            return entry &&
                typeof entry.cachedAt === 'number' &&
                now - entry.cachedAt <= PROJECT_OVERVIEW_STORAGE_TTL_MS &&
                isProjectOverviewLike(entry.data)
        })

        return Object.fromEntries(validEntries)
    } catch {
        return {}
    }
}

function writeStoredProjectOverviews(
    userId: string | null | undefined,
    entries: Record<string, StoredProjectOverview>
) {
    if (typeof window === 'undefined') return

    try {
        const limitedEntries = Object.entries(entries)
            .sort(([, left], [, right]) => right.cachedAt - left.cachedAt)
            .slice(0, PROJECT_OVERVIEW_STORAGE_LIMIT)

        window.localStorage.setItem(
            getProjectOverviewStorageKey(userId),
            JSON.stringify(Object.fromEntries(limitedEntries))
        )
    } catch {
        // localStorage can be unavailable or full; SWR cache still works.
    }
}

function readStoredProjectOverview(
    projectId: string,
    userId: string | null | undefined
): ProjectOverview | null {
    const entries = readStoredProjectOverviews(userId)
    return entries[projectId]?.data ?? null
}

function writeStoredProjectOverview(
    projectId: string,
    userId: string | null | undefined,
    data: ProjectOverview
) {
    const entries = readStoredProjectOverviews(userId)
    entries[projectId] = {
        cachedAt: Date.now(),
        data,
    }
    writeStoredProjectOverviews(userId, entries)
}

function removeStoredProjectOverview(projectId: string, userId: string | null | undefined) {
    const entries = readStoredProjectOverviews(userId)
    if (!entries[projectId]) return

    delete entries[projectId]
    writeStoredProjectOverviews(userId, entries)
}

function makeSafeStoredOverview(data: ProjectOverview): ProjectOverview {
    return {
        ...data,
        currentUserId: '',
        currentUserProjectRole: null,
        canStartProject: false,
        permissions: {
            canReadProject: true,
            canReadTasks: false,
        },
    }
}

// ============ Fetchers ============

async function fetchProjectOverview(projectId: string): Promise<ProjectOverview | null> {
    try {
        const timeoutMs = 15000
        const result = await Promise.race([
            (async () => {
                const { getProjectOverview } = await import('@/app/actions/project')
                return getProjectOverview(projectId)
            })(),
            new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`获取项目概览超时 (${timeoutMs}ms)`)), timeoutMs)
            )
        ])

        if (!result) return null

        return {
            project: {
                id: result.project.id,
                name: result.project.name,
                identifier: result.project.identifier,
                description: result.project.description,
                status: result.project.status,
                health: result.project.health || 'ON_TRACK',
                startDate: result.project.startDate || null,
                endDate: result.project.endDate || null,
                createdAt: new Date(),
                client: result.project.client,
                clientId: result.project.clientId,
                workspace: result.project.workspace,
                lead: result.project.lead,
                leadId: result.project.leadId,
                members: result.project.members || [],
                labelIds: result.project.labelIds || [],
                color: result.project.color,
                _count: result.project._count,
            },
            workspaceId: result.workspaceId,
            currentUserId: result.currentUserId,
            currentUserProjectRole: result.currentUserProjectRole,
            taskStats: result.taskStats,
            phaseCount: result.phaseCount,
            backlogTaskCount: result.backlogTaskCount,
            canStartProject: result.canStartProject,
            permissions: result.permissions,
        }
    } catch (error) {
        console.error('[fetchProjectOverview] Error fetching project:', projectId, error)
        throw error
    }
}

async function fetchProjectStructure(projectId: string): Promise<ProjectStructure | null> {
    try {
        // 添加超时保护，防止 server action 或动态导入永远挂起
        const timeoutMs = 15000
        const result = await Promise.race([
            (async () => {
                const { getProjectTaskStructure } = await import('@/app/actions/project')
                return getProjectTaskStructure(projectId)
            })(),
            new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`获取项目数据超时 (${timeoutMs}ms)`)), timeoutMs)
            )
        ])

        const data = result
        if (!data) return null

        return {
            phases: (data.phases || []) as unknown as ProjectPhase[],
            backlog: (data.backlog || []) as unknown as TaskWithSubtasks[],
            workspaceId: data.workspaceId,
        }
    } catch (error) {
        console.error('[fetchProjectStructure] Error fetching project:', projectId, error)
        throw error // 让 SWR 处理错误和重试
    }
}

async function fetchTaskStats(projectId: string): Promise<TaskStats> {
    const { getProjectTaskStats } = await import('@/app/actions/task')
    return getProjectTaskStats(projectId)
}

async function fetchProjectTasks(projectId: string): Promise<TaskWithSubtasks[]> {
    const { getProjectTasks } = await import('@/app/actions/task')
    return getProjectTasks(projectId)
}

// ============ SWR Keys ============

export const projectKeys = {
    overview: (id: string) => ['project', id, 'overview'] as const,
    structure: (id: string) => ['project', id, 'structure'] as const,
    tasks: (id: string) => ['project', id, 'tasks'] as const,
    stats: (id: string) => ['project', id, 'stats'] as const,
    all: (id: string) => ['project', id] as const,
}

// ============ Hooks ============

/**
 * Hook for project overview (first-screen data only)
 */
export function useProjectOverview(
    projectId: string | null,
    initialData?: ProjectOverview | null,
    currentUserId?: string | null
) {
    const storageUserId = currentUserId ?? (initialData?.currentUserId || null)
    const fallbackData = React.useMemo(() => {
        if (initialData !== undefined) return initialData
        if (!projectId) return undefined

        const storedOverview = readStoredProjectOverview(projectId, storageUserId)
        return storedOverview ? makeSafeStoredOverview(storedOverview) : undefined
    }, [initialData, projectId, storageUserId])

    const swrResult = useSWR(
        projectId ? projectKeys.overview(projectId) : null,
        () => projectId ? fetchProjectOverview(projectId) : null,
        {
            fallbackData,
            revalidateOnFocus: false,
            revalidateOnReconnect: true,
            dedupingInterval: 5000,
            errorRetryCount: 3,
            errorRetryInterval: 2000,
        }
    )

    React.useEffect(() => {
        if (!projectId || !swrResult.data) return

        const resolvedUserId = swrResult.data.currentUserId || storageUserId
        if (!resolvedUserId) return

        writeStoredProjectOverview(projectId, resolvedUserId, swrResult.data)
        if (resolvedUserId !== UNKNOWN_CACHE_USER_ID) {
            removeStoredProjectOverview(projectId, UNKNOWN_CACHE_USER_ID)
        }
    }, [projectId, storageUserId, swrResult.data])

    return swrResult
}

/**
 * Hook for project overview (first-screen data only)
 */
export function useStoredProjectOverview(
    projectId: string | null,
    userId: string | null | undefined
) {
    return React.useMemo(() => {
        if (!projectId) return null
        const storedOverview = readStoredProjectOverview(projectId, userId)
        return storedOverview ? makeSafeStoredOverview(storedOverview) : null
    }, [projectId, userId])
}

/**
 * Hook for project structure (basic info, phases, backlog)
 * This is the primary data needed to render the page
 */
export function useProjectStructure(
    projectId: string | null,
    initialData?: ProjectStructure | null
) {
    return useSWR(
        projectId ? projectKeys.structure(projectId) : null,
        () => projectId ? fetchProjectStructure(projectId) : null,
        {
            fallbackData: initialData,
            revalidateOnFocus: false,
            revalidateOnReconnect: true,
            dedupingInterval: 5000,
            errorRetryCount: 3,
            errorRetryInterval: 2000,
        }
    )
}

/**
 * Hook for task statistics
 */
export function useProjectTaskStats(projectId: string | null) {
    return useSWR(
        projectId ? projectKeys.stats(projectId) : null,
        () => projectId ? fetchTaskStats(projectId) : null,
        {
            revalidateOnFocus: false,
            dedupingInterval: 5000,
        }
    )
}

/**
 * Hook for project tasks list
 */
export function useProjectTasks(projectId: string | null) {
    return useSWR(
        projectId ? projectKeys.tasks(projectId) : null,
        () => projectId ? fetchProjectTasks(projectId) : null,
        {
            revalidateOnFocus: false,
            dedupingInterval: 5000,
        }
    )
}

// ============ Preload Functions ============

/**
 * Preload project data (call on hover for instant load)
 */
export function preloadProjectData(projectId: string) {
    // 预加载首屏概览，完整任务结构由任务页签按需加载
    preload(projectKeys.overview(projectId), () => fetchProjectOverview(projectId))
}

export function warmProjectOverviewCache(projectId: string, data: ProjectOverview) {
    mutate(projectKeys.overview(projectId), data, false)

    if (data.currentUserId) {
        writeStoredProjectOverview(projectId, data.currentUserId, data)
    }
}

export function warmProjectOverviewFromList(
    projectId: string,
    data: Partial<ProjectBasicData> & {
        progress?: number | null
        taskCount?: number | null
    }
) {
    const taskTotal = data.taskCount ?? 0
    const completionRate = typeof data.progress === 'number' ? Math.round(data.progress) : 0
    const partialOverview: ProjectOverview = {
        project: data as ProjectBasicData,
        workspaceId: data.workspace?.id ?? null,
        currentUserId: '',
        currentUserProjectRole: null,
        taskStats: {
            total: taskTotal,
            done: Math.round(taskTotal * (completionRate / 100)),
            inProgress: 0,
            todo: Math.max(0, taskTotal - Math.round(taskTotal * (completionRate / 100))),
            completionRate,
        },
        phaseCount: 0,
        backlogTaskCount: 0,
        canStartProject: taskTotal > 0,
        permissions: {
            canReadProject: true,
            canReadTasks: false,
        },
    }

    mutate(projectKeys.overview(projectId), partialOverview, false)
}

/**
 * Set initial project data from list (avoids initial fetch)
 */
export function setProjectInitialData(projectId: string, data: Partial<ProjectBasicData>) {
    // 将列表页的数据设置为概览初始缓存，这样打开详情页时会立即显示项目标题等基础信息
    warmProjectOverviewFromList(projectId, data)
}

// ============ Mutate Functions ============

/**
 * Revalidate all project data
 */
export function revalidateProjectData(projectId: string) {
    mutate(projectKeys.overview(projectId))
    mutate(projectKeys.structure(projectId))
    mutate(projectKeys.tasks(projectId))
    mutate(projectKeys.stats(projectId))
}

/**
 * Update project structure cache optimistically
 */
export function updateProjectCache(
    projectId: string,
    updater: (current: ProjectStructure | null | undefined) => ProjectStructure | null
) {
    mutate(projectKeys.structure(projectId), updater, false)
}

/**
 * Update project overview cache optimistically
 */
export function updateProjectOverviewCache(
    projectId: string,
    updater: (current: ProjectOverview | null | undefined) => ProjectOverview | null
) {
    mutate(projectKeys.overview(projectId), updater, false)
}

/**
 * Update task stats cache optimistically
 */
export function updateTaskStatsCache(
    projectId: string,
    updater: (current: TaskStats | null | undefined) => TaskStats | null
) {
    mutate(projectKeys.stats(projectId), updater, false)
}
