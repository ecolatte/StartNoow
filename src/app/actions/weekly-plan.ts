'use server'

import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import type { CycleStatus, TaskPriority, TaskStatus } from '@prisma/client'
import {
    ensureUserDailyRhythmCoverage,
    getUserDailyRhythmRange,
    summarizeDailyRhythmPoints,
    type DailyRhythmPoint,
} from '@/lib/rhythm/daily-service'
import { calculateCycleIRS, calculateTaskLoad, type IRSTask } from '@/lib/math/irs-engine'
import { checkWorkspacePermission } from '@/lib/permissions/permission'
import { normalizeTaskStatusValue } from '@/lib/rhythm/engine'
import {
    getCycleReferenceDate,
    getWeeklyPlanNumbersForTask,
    selectWeeklyPlanOverviewItems,
    type WeeklyPlanTaskTimeFields,
} from '@/lib/weekly-plan'

export interface WeeklyPlanTaskData {
    id: string
    number: number
    title: string
    description: string | null
    status: TaskStatus
    priority: TaskPriority
    dueDate: Date | null
    startTime: Date | null
    endTime: Date | null
    reminderTime: Date | null
    isAllDay: boolean
    createdAt: Date
    updatedAt: Date
    workspaceId: string
    projectId: string | null
    assigneeId: string | null
    parentId: string | null
    project: { id: string; name: string; color: string | null } | null
}

export interface WeeklyPlanMembership {
    id: string
    name: string
    number: number | null
    startDate: Date
    endDate: Date
    status: CycleStatus
}

export interface WeeklyPlanSummary {
    totalTasks: number
    completedTasks: number
    progressPercent: number
    startedTasks: number
    irsScore: number
}

export interface WeeklyPlanTrendPoint extends WeeklyPlanSummary {
    cycleId: string | null
    label: string
    startDate: Date | null
    endDate: Date | null
    isPlaceholder: boolean
}

export interface WeeklyPlanTrendWindow {
    focusCycleId: string
    points: WeeklyPlanTrendPoint[]
}

export interface WeeklyPlanOverviewItem extends WeeklyPlanSummary {
    id: string
    name: string
    number: number | null
    startDate: Date
    endDate: Date
    status: CycleStatus
}

export interface WeeklyPlanOverviewData {
    items: WeeklyPlanOverviewItem[]
    expandedCycleId: string | null
    expandedTrendWindow: WeeklyPlanTrendWindow | null
}

export interface WeeklyPlanDetailData {
    cycle: {
        id: string
        name: string
        number: number | null
        startDate: Date
        endDate: Date
        status: CycleStatus
    }
    summary: WeeklyPlanSummary
    trendWindow: WeeklyPlanTrendWindow
    tasks: WeeklyPlanTaskData[]
}

type WeeklyPlanCycleRecord = {
    id: string
    name: string
    number: number | null
    description: string | null
    startDate: Date
    endDate: Date
    status: CycleStatus
    workspaceId: string
}

type WeeklyPlanTaskRecord = {
    id: string
    number: number
    title: string
    description: string | null
    status: TaskStatus
    priority: TaskPriority
    dueDate: Date | null
    startTime: Date | null
    endTime: Date | null
    reminderTime: Date | null
    isAllDay: boolean
    createdAt: Date
    updatedAt: Date
    workspaceId: string
    projectId: string | null
    assigneeId: string | null
    parentId: string | null
    complexity: number
    risk: number
    timeCost: number
    isRecurrent: boolean
    loadScore: number | null
    estimate: number | null
    assignees: { userId: string }[]
    project: { id: string; name: string; color: string | null } | null
}

type WeeklyPlanIRSPayload = WeeklyPlanTaskData & {
    complexity?: number
    risk?: number
    timeCost?: number
    isRecurrent?: boolean
    loadScore?: number | null
    estimate?: number | null
    ownerCount?: number
}

type WeeklyPlanTaskActivityRecord = {
    taskId: string
    createdAt: Date
    oldValue: string | null
    newValue: string | null
}

type WeeklyPlanCycleSnapshot = WeeklyPlanOverviewItem & {
    tasks: WeeklyPlanIRSPayload[]
}

const WEEKLY_PLAN_TASK_SELECT = {
    id: true,
    number: true,
    title: true,
    description: true,
    status: true,
    priority: true,
    dueDate: true,
    startTime: true,
    endTime: true,
    reminderTime: true,
    isAllDay: true,
    createdAt: true,
    updatedAt: true,
    workspaceId: true,
    projectId: true,
    assigneeId: true,
    parentId: true,
    complexity: true,
    risk: true,
    timeCost: true,
    isRecurrent: true,
    loadScore: true,
    estimate: true,
    assignees: {
        select: {
            userId: true,
        },
    },
    project: {
        select: {
            id: true,
            name: true,
            color: true,
        },
    },
} as const

function deriveCycleStatus(startDate: Date, endDate: Date, referenceDate: Date = new Date()): CycleStatus {
    const now = referenceDate.getTime()
    if (startDate.getTime() <= now && endDate.getTime() >= now) {
        return 'ACTIVE'
    }
    if (startDate.getTime() > now) {
        return 'PLANNED'
    }
    return 'COMPLETED'
}

function mapCycleRecord(cycle: WeeklyPlanCycleRecord, referenceDate: Date = new Date()): WeeklyPlanCycleRecord {
    return {
        ...cycle,
        status: deriveCycleStatus(cycle.startDate, cycle.endDate, referenceDate),
    }
}

function buildWeeklyPlanMembership(cycle: WeeklyPlanCycleRecord): WeeklyPlanMembership {
    return {
        id: cycle.id,
        name: cycle.name,
        number: cycle.number,
        startDate: cycle.startDate,
        endDate: cycle.endDate,
        status: cycle.status,
    }
}

async function listWorkspaceWeeklyPlanCycles(workspaceId: string): Promise<WeeklyPlanCycleRecord[]> {
    const cycles = await prisma.cycle.findMany({
        where: {
            workspaceId,
            number: { not: null },
        },
        select: {
            id: true,
            name: true,
            number: true,
            description: true,
            startDate: true,
            endDate: true,
            status: true,
            workspaceId: true,
        },
        orderBy: { startDate: 'desc' },
    })

    const now = new Date()
    return cycles.map((cycle) => mapCycleRecord(cycle, now))
}

function getWeeklyPlanTaskFilter(userId: string, workspaceId: string) {
    return {
        workspaceId,
        deletedAt: null,
        status: { not: 'DELETED' as const },
        AND: [
            {
                OR: [
                    { startTime: { not: null } },
                    { endTime: { not: null } },
                    { dueDate: { not: null } },
                ],
            },
            {
                OR: [
                    { projectId: null },
                    { project: { deletedAt: null, status: { not: 'DELETED' as const } } },
                ],
            },
        ],
        OR: [
            { creatorId: userId },
            { assigneeId: userId },
            { assignees: { some: { userId } } },
        ],
    }
}

async function canAccessWeeklyPlanWorkspace(userId: string, workspaceId: string): Promise<boolean> {
    return checkWorkspacePermission(userId, workspaceId, 'TASK', 'READ')
}

function mapWeeklyPlanTask(task: WeeklyPlanTaskRecord): WeeklyPlanIRSPayload {
    const ownerCount = new Set([
        task.assigneeId,
        ...task.assignees.map((assignee) => assignee.userId),
    ].filter((value): value is string => Boolean(value))).size

    return {
        id: task.id,
        number: task.number,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        dueDate: task.dueDate,
        startTime: task.startTime,
        endTime: task.endTime,
        reminderTime: task.reminderTime,
        isAllDay: task.isAllDay,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        workspaceId: task.workspaceId,
        projectId: task.projectId,
        assigneeId: task.assigneeId,
        parentId: task.parentId,
        project: task.project,
        complexity: task.complexity,
        risk: task.risk,
        timeCost: task.timeCost,
        isRecurrent: task.isRecurrent,
        loadScore: task.loadScore,
        estimate: task.estimate,
        ownerCount,
    }
}

function calculatePersonalIRS(tasks: WeeklyPlanIRSPayload[], referenceDate: Date): number {
    if (tasks.length === 0) return 0

    const irsTasks: IRSTask[] = tasks.map((task) => ({
        id: task.id,
        status: task.status,
        complexity: typeof task.complexity === 'number' ? task.complexity : 1,
        risk: typeof task.risk === 'number' ? task.risk : 1,
        timeCost: typeof task.timeCost === 'number' ? task.timeCost : 1,
        isRecurrent: Boolean(task.isRecurrent),
        loadScore: calculateTaskLoad({
            complexity: typeof task.complexity === 'number' ? task.complexity : 1,
            risk: typeof task.risk === 'number' ? task.risk : 1,
            timeCost: typeof task.timeCost === 'number' ? task.timeCost : 1,
            isRecurrent: Boolean(task.isRecurrent),
            estimate: typeof task.estimate === 'number' ? task.estimate : undefined,
            priority: task.priority,
            dueDate: task.dueDate,
        }, { referenceDate }) / Math.max(1, task.ownerCount ?? 1),
        estimate: typeof task.estimate === 'number' ? task.estimate : undefined,
        priority: task.priority,
        dueDate: task.dueDate,
        projectId: task.projectId,
    }))

    return calculateCycleIRS({
        tasks: irsTasks,
        referenceDate,
        useTaskLoadScore: true,
    }).normalizedScore
}

function isWaitingTaskStatus(status: TaskStatus): boolean {
    return status === 'TODO' || status === 'BACKLOG'
}

function getStartedTaskCount(
    tasks: WeeklyPlanTaskData[],
    startDate: Date,
    endDate: Date,
    activitiesByTaskId: Map<string, WeeklyPlanTaskActivityRecord[]>
): number {
    if (tasks.length === 0) return 0

    const startedTaskIds = new Set<string>()

    for (const task of tasks) {
        const activities = activitiesByTaskId.get(task.id) ?? []
        for (const activity of activities) {
            if (activity.createdAt < startDate || activity.createdAt > endDate) continue

            const oldStatus = normalizeTaskStatusValue(activity.oldValue)
            const newStatus = normalizeTaskStatusValue(activity.newValue)
            if (oldStatus && newStatus && isWaitingTaskStatus(oldStatus) && !isWaitingTaskStatus(newStatus)) {
                startedTaskIds.add(task.id)
                break
            }
        }

        if (!startedTaskIds.has(task.id) && !isWaitingTaskStatus(task.status)) {
            startedTaskIds.add(task.id)
        }
    }

    return startedTaskIds.size
}

function buildWeeklyPlanSummary(
    tasks: WeeklyPlanIRSPayload[],
    startDate: Date,
    endDate: Date,
    activitiesByTaskId: Map<string, WeeklyPlanTaskActivityRecord[]>,
    referenceDate: Date,
    dailyPoints: DailyRhythmPoint[]
): WeeklyPlanSummary {
    const totalTasks = tasks.length
    const completedTasks = tasks.filter((task) => task.status === 'DONE' || task.status === 'ARCHIVED').length
    const progressPercent = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100)
    const startedTasks = getStartedTaskCount(tasks, startDate, endDate, activitiesByTaskId)
    const irsScore = dailyPoints.length > 0
        ? summarizeDailyRhythmPoints('self', startDate, endDate, dailyPoints).averageOffsetScore
        : calculatePersonalIRS(tasks, referenceDate)

    return {
        totalTasks,
        completedTasks,
        progressPercent,
        startedTasks,
        irsScore,
    }
}

function toWeeklyPlanOverviewItem(cycle: WeeklyPlanCycleSnapshot): WeeklyPlanOverviewItem {
    return {
        id: cycle.id,
        name: cycle.name,
        number: cycle.number,
        startDate: cycle.startDate,
        endDate: cycle.endDate,
        status: cycle.status,
        totalTasks: cycle.totalTasks,
        completedTasks: cycle.completedTasks,
        progressPercent: cycle.progressPercent,
        startedTasks: cycle.startedTasks,
        irsScore: cycle.irsScore,
    }
}

function shiftWeekRange(startDate: Date, endDate: Date, offset: number) {
    const deltaDays = offset * 7
    const start = new Date(startDate)
    start.setDate(start.getDate() + deltaDays)
    const end = new Date(endDate)
    end.setDate(end.getDate() + deltaDays)

    return {
        startDate: start,
        endDate: end,
    }
}

function getUtcDayStart(date: Date) {
    const value = new Date(date)
    value.setUTCHours(0, 0, 0, 0)
    return value
}

function getUtcDayEnd(date: Date) {
    const value = new Date(date)
    value.setUTCHours(23, 59, 59, 999)
    return value
}

function formatTrendLabel(startDate: Date, endDate: Date): string {
    return `${startDate.getMonth() + 1}/${startDate.getDate()}-${endDate.getMonth() + 1}/${endDate.getDate()}`
}

function buildWeeklyPlanTrendWindow(
    cycles: WeeklyPlanCycleSnapshot[],
    focusCycleId: string
): WeeklyPlanTrendWindow {
    const ordered = [...cycles].sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
    const focusIndex = ordered.findIndex((cycle) => cycle.id === focusCycleId)

    if (focusIndex === -1) {
        return {
            focusCycleId,
            points: [],
        }
    }

    const focus = ordered[focusIndex]
    const offsets = focus.status === 'ACTIVE' ? [-3, -2, -1, 0] : [-2, -1, 0, 1]
    const points = offsets.map((offset) => {
        const cycle = ordered[focusIndex + offset]

        if (cycle) {
            return {
                cycleId: cycle.id,
                label: formatTrendLabel(cycle.startDate, cycle.endDate),
                startDate: cycle.startDate,
                endDate: cycle.endDate,
                totalTasks: cycle.totalTasks,
                completedTasks: cycle.completedTasks,
                progressPercent: cycle.progressPercent,
                startedTasks: cycle.startedTasks,
                irsScore: cycle.irsScore,
                isPlaceholder: false,
            } satisfies WeeklyPlanTrendPoint
        }

        const placeholderRange = shiftWeekRange(focus.startDate, focus.endDate, offset)
        return {
            cycleId: null,
            label: formatTrendLabel(placeholderRange.startDate, placeholderRange.endDate),
            startDate: placeholderRange.startDate,
            endDate: placeholderRange.endDate,
            totalTasks: 0,
            completedTasks: 0,
            progressPercent: 0,
            startedTasks: 0,
            irsScore: 0,
            isPlaceholder: true,
        } satisfies WeeklyPlanTrendPoint
    })

    return {
        focusCycleId,
        points,
    }
}

async function getWeeklyPlanCycleSnapshots(
    workspaceId: string,
    userId: string,
    options?: {
        hydrateDailyRhythmsForCycleId?: string
    }
): Promise<WeeklyPlanCycleSnapshot[]> {
    const [cycles, tasks] = await Promise.all([
        listWorkspaceWeeklyPlanCycles(workspaceId),
        prisma.task.findMany({
            where: getWeeklyPlanTaskFilter(userId, workspaceId),
            orderBy: [
                { status: 'asc' },
                { dueDate: 'asc' },
                { priority: 'desc' },
                { createdAt: 'desc' },
            ],
            select: WEEKLY_PLAN_TASK_SELECT,
        }),
    ])

    if (cycles.length > 0 && options?.hydrateDailyRhythmsForCycleId) {
        const orderedCycles = [...cycles].sort((left, right) => left.startDate.getTime() - right.startDate.getTime())
        const focusIndex = orderedCycles.findIndex((cycle) => cycle.id === options.hydrateDailyRhythmsForCycleId)

        if (focusIndex >= 0) {
            const rangeStartCycle = orderedCycles[Math.max(0, focusIndex - 2)]
            const rangeEndCycle = orderedCycles[Math.min(orderedCycles.length - 1, focusIndex + 2)]

            await ensureUserDailyRhythmCoverage(
                workspaceId,
                userId,
                rangeStartCycle.startDate,
                rangeEndCycle.endDate,
            )
        }
    }

    const dailyRhythmPoints = cycles.length > 0
        ? await getUserDailyRhythmRange(
            workspaceId,
            userId,
            cycles.reduce((min, cycle) => cycle.startDate.getTime() < min.getTime() ? cycle.startDate : min, cycles[0].startDate),
            cycles.reduce((max, cycle) => cycle.endDate.getTime() > max.getTime() ? cycle.endDate : max, cycles[0].endDate),
        )
        : []

    const cycleByNumber = new Map<number, WeeklyPlanCycleRecord>()
    const taskMap = new Map<string, WeeklyPlanIRSPayload[]>()

    for (const cycle of cycles) {
        if (typeof cycle.number === 'number') {
            cycleByNumber.set(cycle.number, cycle)
        }
        taskMap.set(cycle.id, [])
    }

    for (const task of tasks) {
        const mappedTask = mapWeeklyPlanTask(task)
        for (const number of getWeeklyPlanNumbersForTask(task)) {
            const cycle = cycleByNumber.get(number)
            if (!cycle) continue
            const existing = taskMap.get(cycle.id)
            if (!existing) continue
            existing.push(mappedTask)
        }
    }

    const taskIds = [...new Set(tasks.map((task) => task.id))]
    const activities = taskIds.length === 0 ? [] : await prisma.taskActivity.findMany({
            where: {
                taskId: { in: taskIds },
                action: 'STATUS_CHANGED',
            },
            select: {
                taskId: true,
                createdAt: true,
                oldValue: true,
                newValue: true,
            },
        })
    const activitiesByTaskId = new Map<string, WeeklyPlanTaskActivityRecord[]>()
    for (const activity of activities) {
        const existing = activitiesByTaskId.get(activity.taskId) ?? []
        existing.push(activity)
        activitiesByTaskId.set(activity.taskId, existing)
    }

    return cycles.map((cycle) => {
        const cycleTasks = taskMap.get(cycle.id) ?? []
        const referenceDate = getCycleReferenceDate(cycle.startDate, cycle.endDate)
        const cycleStart = getUtcDayStart(cycle.startDate)
        const cycleEnd = getUtcDayEnd(cycle.endDate)
        const cycleDailyPoints = dailyRhythmPoints.filter((point) =>
            point.date.getTime() >= cycleStart.getTime()
            && point.date.getTime() <= cycleEnd.getTime()
        )
        const summary = buildWeeklyPlanSummary(
            cycleTasks,
            cycle.startDate,
            cycle.endDate,
            activitiesByTaskId,
            referenceDate,
            cycleDailyPoints
        )

        return {
            id: cycle.id,
            name: cycle.name,
            number: cycle.number,
            startDate: cycle.startDate,
            endDate: cycle.endDate,
            status: cycle.status,
            tasks: cycleTasks,
            ...summary,
        } satisfies WeeklyPlanCycleSnapshot
    })
}

export async function getWeeklyPlansForTasks(
    workspaceId: string,
    tasks: Array<{ id: string } & WeeklyPlanTaskTimeFields>
): Promise<Map<string, WeeklyPlanMembership[]>> {
    const numbers = [...new Set(tasks.flatMap((task) => getWeeklyPlanNumbersForTask(task)))]
    const memberships = new Map<string, WeeklyPlanMembership[]>()

    if (numbers.length === 0) {
        return memberships
    }

    const cycleByNumber = new Map<number, WeeklyPlanCycleRecord>()
    const cycles = await prisma.cycle.findMany({
        where: {
            workspaceId,
            number: { in: numbers },
        },
        select: {
            id: true,
            name: true,
            number: true,
            description: true,
            startDate: true,
            endDate: true,
            status: true,
            workspaceId: true,
        },
    })

    const now = new Date()
    for (const cycle of cycles) {
        if (typeof cycle.number === 'number') {
            cycleByNumber.set(cycle.number, mapCycleRecord(cycle, now))
        }
    }

    for (const task of tasks) {
        const weeklyPlans = getWeeklyPlanNumbersForTask(task)
            .map((number) => cycleByNumber.get(number))
            .filter((cycle): cycle is WeeklyPlanCycleRecord => Boolean(cycle))
            .sort((left, right) => left.startDate.getTime() - right.startDate.getTime())
            .map(buildWeeklyPlanMembership)

        memberships.set(task.id, weeklyPlans)
    }

    return memberships
}

export async function getWeeklyPlanOverview(workspaceId: string): Promise<WeeklyPlanOverviewData> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId || !(await canAccessWeeklyPlanWorkspace(userId, workspaceId))) {
        return {
            items: [],
            expandedCycleId: null,
            expandedTrendWindow: null,
        }
    }

    const cycleSnapshots = await getWeeklyPlanCycleSnapshots(workspaceId, userId)
    const summaries = cycleSnapshots.map(toWeeklyPlanOverviewItem)
    const { expandedItem, items } = selectWeeklyPlanOverviewItems(summaries)

    return {
        items,
        expandedCycleId: expandedItem?.id ?? null,
        expandedTrendWindow: expandedItem
            ? buildWeeklyPlanTrendWindow(cycleSnapshots, expandedItem.id)
            : null,
    }
}

export async function getWeeklyPlanDetail(cycleId: string): Promise<WeeklyPlanDetailData | null> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId) {
        return null
    }

    const cycleRef = await prisma.cycle.findUnique({
        where: { id: cycleId },
        select: {
            workspaceId: true,
        },
    })

    if (!cycleRef) {
        return null
    }

    if (!(await canAccessWeeklyPlanWorkspace(userId, cycleRef.workspaceId))) {
        return null
    }

    const cycleSnapshots = await getWeeklyPlanCycleSnapshots(cycleRef.workspaceId, userId, {
        hydrateDailyRhythmsForCycleId: cycleId,
    })
    const cycle = cycleSnapshots.find((item) => item.id === cycleId)

    if (!cycle) {
        return null
    }

    return {
        cycle: {
            id: cycle.id,
            name: cycle.name,
            number: cycle.number,
            startDate: cycle.startDate,
            endDate: cycle.endDate,
            status: cycle.status,
        },
        summary: {
            totalTasks: cycle.totalTasks,
            completedTasks: cycle.completedTasks,
            progressPercent: cycle.progressPercent,
            startedTasks: cycle.startedTasks,
            irsScore: cycle.irsScore,
        },
        trendWindow: buildWeeklyPlanTrendWindow(cycleSnapshots, cycle.id),
        tasks: cycle.tasks,
    }
}

export async function resolveWeeklyPlanShortcut(
    workspaceId: string,
    shortcut: 'current' | 'next'
): Promise<string | null> {
    const session = await auth()
    const userId = session?.user?.id

    if (!userId || !(await canAccessWeeklyPlanWorkspace(userId, workspaceId))) {
        return null
    }

    const cycles = await listWorkspaceWeeklyPlanCycles(workspaceId)

    if (shortcut === 'current') {
        const now = new Date().getTime()
        const cycle = cycles.find((item) => item.startDate.getTime() <= now && item.endDate.getTime() >= now)
        if (cycle) return cycle.id
    }

    if (shortcut === 'next') {
        const now = new Date()
        const cycle = cycles
            .filter((item) => item.startDate.getTime() > now.getTime())
            .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())[0]
        return cycle?.id ?? null
    }

    return null
}
