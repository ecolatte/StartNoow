import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

export type PlanningSessionStatus =
    | 'IDLE'
    | 'ACTIVE'
    | 'PAUSED'
    | 'READY_TO_APPLY'
    | 'APPLIED'
    | 'DISCARDED'
    | 'INTERRUPTED'

export type PlanningBlueprintSubtask = {
    title: string
}

export type PlanningBlueprintTask = {
    title: string
    description?: string | null
    priority?: 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE' | null
    startTime?: string | null
    endTime?: string | null
    dueDate?: string | null
    subtasks?: PlanningBlueprintSubtask[]
}

export type PlanningBlueprintPhase = {
    title: string
    description?: string | null
    startDate?: string | null
    endDate?: string | null
    tasks?: PlanningBlueprintTask[]
}

export type PlanningBlueprint = {
    name?: string | null
    summary?: string | null
    description?: string | null
    clientName?: string | null
    clientId?: string | null
    startDate?: string | null
    endDate?: string | null
    status?: string | null
    health?: string | null
    icon?: string | null
    color?: string | null
    phases?: PlanningBlueprintPhase[]
}

export type PlanningSessionApplyMode = 'create_new' | 'update_existing'

export interface PlanningSession {
    id: string
    workspaceId: string | null
    projectId: string | null
    source: 'ai' | 'manual'
    status: PlanningSessionStatus
    applyMode: PlanningSessionApplyMode
    blueprint: PlanningBlueprint | null
    title: string
    lastEventSummary: string | null
    createdAt: number
    updatedAt: number
}

type StartPlanningSessionInput = {
    workspaceId?: string | null
    projectId?: string | null
    blueprint?: PlanningBlueprint | null
    source?: 'ai' | 'manual'
    applyMode?: PlanningSessionApplyMode
    status?: PlanningSessionStatus
    title?: string | null
    eventSummary?: string | null
}

type UpdatePlanningBlueprintInput = {
    blueprint: PlanningBlueprint
    status?: PlanningSessionStatus
    eventSummary?: string | null
}

type PlanningSessionState = {
    session: PlanningSession | null
    startSession: (input?: StartPlanningSessionInput) => PlanningSession
    updateBlueprint: (input: UpdatePlanningBlueprintInput) => void
    updateBlueprintProject: (updates: Partial<PlanningBlueprint>, eventSummary?: string | null) => void
    updateBlueprintPhase: (phaseIndex: number, updates: Partial<PlanningBlueprintPhase>, eventSummary?: string | null) => void
    updateBlueprintTask: (phaseIndex: number, taskIndex: number, updates: Partial<PlanningBlueprintTask>, eventSummary?: string | null) => void
    updateBlueprintSubtask: (phaseIndex: number, taskIndex: number, subtaskIndex: number, updates: Partial<PlanningBlueprintSubtask>, eventSummary?: string | null) => void
    addBlueprintPhase: (phase: PlanningBlueprintPhase, eventSummary?: string | null) => void
    addBlueprintTask: (phaseIndex: number, task: PlanningBlueprintTask, eventSummary?: string | null) => void
    addBlueprintSubtask: (phaseIndex: number, taskIndex: number, subtask: PlanningBlueprintSubtask, eventSummary?: string | null) => void
    moveBlueprintTask: (fromPhaseIndex: number, fromTaskIndex: number, toPhaseIndex: number, toTaskIndex?: number, eventSummary?: string | null) => void
    deleteBlueprintPhase: (phaseIndex: number, eventSummary?: string | null) => void
    deleteBlueprintTask: (phaseIndex: number, taskIndex: number, eventSummary?: string | null) => void
    deleteBlueprintSubtask: (phaseIndex: number, taskIndex: number, subtaskIndex: number, eventSummary?: string | null) => void
    setStatus: (status: PlanningSessionStatus, eventSummary?: string | null) => void
    pauseSession: (eventSummary?: string | null) => void
    resumeSession: (eventSummary?: string | null) => void
    markApplied: (projectId?: string | null, eventSummary?: string | null) => void
    discardSession: (eventSummary?: string | null) => void
    clearSession: () => void
}

function createPlanningSessionId(): string {
    return `planning_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

const noopPlanningSessionStorage: StateStorage = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
}

function getPlanningSessionStorage(): StateStorage {
    return typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : noopPlanningSessionStorage
}

function getBlueprintTitle(blueprint: PlanningBlueprint | null | undefined, fallback?: string | null): string {
    return blueprint?.name?.trim() || fallback?.trim() || '未命名项目规划'
}

export function normalizePlanningBlueprint(blueprint: PlanningBlueprint | null | undefined): PlanningBlueprint | null {
    if (!blueprint) {
        return null
    }

    return {
        ...blueprint,
        phases: (blueprint.phases ?? []).map((phase) => ({
            ...phase,
            tasks: (phase.tasks ?? []).map((task) => ({
                ...task,
                subtasks: task.subtasks ?? [],
            })),
        })),
    }
}

export function mergePlanningBlueprint(
    base: PlanningBlueprint | null | undefined,
    patch: Partial<PlanningBlueprint> & { phases?: PlanningBlueprintPhase[] }
): PlanningBlueprint | null {
    const normalizedBase = normalizePlanningBlueprint(base)
    if (!normalizedBase && Object.keys(patch).length === 0) {
        return null
    }

    const merged: PlanningBlueprint = {
        ...(normalizedBase ?? {}),
        ...patch,
        phases: patch.phases !== undefined
            ? (patch.phases ?? []).map((phase) => ({
                ...phase,
                tasks: (phase.tasks ?? []).map((task) => ({
                    ...task,
                    subtasks: task.subtasks ?? [],
                })),
            }))
            : (normalizedBase?.phases ?? []),
    }

    return normalizePlanningBlueprint(merged)
}

function cloneBlueprintWithDefaults(blueprint: PlanningBlueprint | null | undefined): PlanningBlueprint {
    return normalizePlanningBlueprint(blueprint) ?? { phases: [] }
}

function commitBlueprintUpdate(
    get: () => PlanningSessionState,
    updater: (blueprint: PlanningBlueprint) => PlanningBlueprint,
    eventSummary?: string | null
) {
    const existing = get().session
    if (!existing) {
        return
    }

    const nextBlueprint = normalizePlanningBlueprint(updater(cloneBlueprintWithDefaults(existing.blueprint)))
    if (!nextBlueprint) {
        return
    }

    get().updateBlueprint({
        blueprint: nextBlueprint,
        eventSummary: eventSummary ?? existing.lastEventSummary,
    })
}

function inferStatus(blueprint: PlanningBlueprint | null, requested?: PlanningSessionStatus): PlanningSessionStatus {
    if (requested && requested !== 'IDLE') {
        return requested
    }

    if (!blueprint) {
        return 'ACTIVE'
    }

    const phaseCount = blueprint.phases?.length ?? 0
    const taskCount = blueprint.phases?.reduce((sum, phase) => sum + (phase.tasks?.length ?? 0), 0) ?? 0
    return phaseCount > 0 && taskCount > 0 ? 'READY_TO_APPLY' : 'ACTIVE'
}

export const usePlanningSessionStore = create<PlanningSessionState>()(
    persist(
        (set, get) => ({
            session: null,

            startSession: (input = {}) => {
                const now = Date.now()
                const blueprint = normalizePlanningBlueprint(input.blueprint)
                const existing = get().session
                const nextSession: PlanningSession = {
                    id: existing?.id ?? createPlanningSessionId(),
                    workspaceId: input.workspaceId ?? existing?.workspaceId ?? null,
                    projectId: input.projectId ?? existing?.projectId ?? null,
                    source: input.source ?? existing?.source ?? 'ai',
                    status: inferStatus(blueprint, input.status),
                    applyMode: input.applyMode ?? existing?.applyMode ?? (input.projectId ? 'update_existing' : 'create_new'),
                    blueprint,
                    title: getBlueprintTitle(blueprint, input.title ?? existing?.title),
                    lastEventSummary: input.eventSummary ?? existing?.lastEventSummary ?? null,
                    createdAt: existing?.createdAt ?? now,
                    updatedAt: now,
                }

                set({ session: nextSession })
                return nextSession
            },

            updateBlueprint: ({ blueprint, status, eventSummary }) => {
                const normalized = normalizePlanningBlueprint(blueprint)
                const existing = get().session
                if (!existing) {
                    get().startSession({
                        blueprint: normalized,
                        status,
                        eventSummary,
                    })
                    return
                }

                set({
                    session: {
                        ...existing,
                        blueprint: normalized,
                        title: getBlueprintTitle(normalized, existing.title),
                        status: inferStatus(normalized, status),
                        lastEventSummary: eventSummary ?? existing.lastEventSummary,
                        updatedAt: Date.now(),
                    },
                })
            },

            updateBlueprintProject: (updates, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => mergePlanningBlueprint(blueprint, updates) ?? blueprint, eventSummary ?? '项目经理更新了蓝图信息')
            },

            updateBlueprintPhase: (phaseIndex, updates, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => {
                    const phases = [...(blueprint.phases ?? [])]
                    const phase = phases[phaseIndex]
                    if (!phase) return blueprint
                    phases[phaseIndex] = {
                        ...phase,
                        ...updates,
                        tasks: updates.tasks ?? phase.tasks ?? [],
                    }
                    return { ...blueprint, phases }
                }, eventSummary ?? '项目经理更新了阶段')
            },

            updateBlueprintTask: (phaseIndex, taskIndex, updates, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => {
                    const phases = [...(blueprint.phases ?? [])]
                    const phase = phases[phaseIndex]
                    const task = phase?.tasks?.[taskIndex]
                    if (!phase || !task) return blueprint
                    const tasks = [...(phase.tasks ?? [])]
                    tasks[taskIndex] = {
                        ...task,
                        ...updates,
                        subtasks: updates.subtasks ?? task.subtasks ?? [],
                    }
                    phases[phaseIndex] = { ...phase, tasks }
                    return { ...blueprint, phases }
                }, eventSummary ?? '项目经理更新了任务')
            },

            updateBlueprintSubtask: (phaseIndex, taskIndex, subtaskIndex, updates, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => {
                    const phases = [...(blueprint.phases ?? [])]
                    const phase = phases[phaseIndex]
                    const task = phase?.tasks?.[taskIndex]
                    const subtask = task?.subtasks?.[subtaskIndex]
                    if (!phase || !task || !subtask) return blueprint
                    const subtasks = [...(task.subtasks ?? [])]
                    subtasks[subtaskIndex] = { ...subtask, ...updates }
                    const tasks = [...(phase.tasks ?? [])]
                    tasks[taskIndex] = { ...task, subtasks }
                    phases[phaseIndex] = { ...phase, tasks }
                    return { ...blueprint, phases }
                }, eventSummary ?? '项目经理更新了子任务')
            },

            addBlueprintPhase: (phase, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => ({
                    ...blueprint,
                    phases: [...(blueprint.phases ?? []), { ...phase, tasks: phase.tasks ?? [] }],
                }), eventSummary ?? '项目经理添加了阶段')
            },

            addBlueprintTask: (phaseIndex, task, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => {
                    const phases = [...(blueprint.phases ?? [])]
                    const phase = phases[phaseIndex]
                    if (!phase) return blueprint
                    phases[phaseIndex] = {
                        ...phase,
                        tasks: [...(phase.tasks ?? []), { ...task, subtasks: task.subtasks ?? [] }],
                    }
                    return { ...blueprint, phases }
                }, eventSummary ?? '项目经理添加了任务')
            },

            addBlueprintSubtask: (phaseIndex, taskIndex, subtask, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => {
                    const phases = [...(blueprint.phases ?? [])]
                    const phase = phases[phaseIndex]
                    const task = phase?.tasks?.[taskIndex]
                    if (!phase || !task) return blueprint
                    const tasks = [...(phase.tasks ?? [])]
                    tasks[taskIndex] = {
                        ...task,
                        subtasks: [...(task.subtasks ?? []), subtask],
                    }
                    phases[phaseIndex] = { ...phase, tasks }
                    return { ...blueprint, phases }
                }, eventSummary ?? '项目经理添加了子任务')
            },

            moveBlueprintTask: (fromPhaseIndex, fromTaskIndex, toPhaseIndex, toTaskIndex, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => {
                    const phases = [...(blueprint.phases ?? [])]
                    const fromPhase = phases[fromPhaseIndex]
                    const toPhase = phases[toPhaseIndex]
                    const movingTask = fromPhase?.tasks?.[fromTaskIndex]
                    if (!fromPhase || !toPhase || !movingTask) return blueprint

                    const fromTasks = [...(fromPhase.tasks ?? [])]
                    fromTasks.splice(fromTaskIndex, 1)
                    const toTasks = fromPhaseIndex === toPhaseIndex ? fromTasks : [...(toPhase.tasks ?? [])]
                    const insertionIndex = Math.max(0, Math.min(toTaskIndex ?? toTasks.length, toTasks.length))
                    toTasks.splice(insertionIndex, 0, movingTask)

                    phases[fromPhaseIndex] = { ...fromPhase, tasks: fromTasks }
                    phases[toPhaseIndex] = { ...toPhase, tasks: toTasks }
                    return { ...blueprint, phases }
                }, eventSummary ?? '项目经理移动了任务')
            },

            deleteBlueprintPhase: (phaseIndex, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => ({
                    ...blueprint,
                    phases: (blueprint.phases ?? []).filter((_, index) => index !== phaseIndex),
                }), eventSummary ?? '项目经理删除了阶段')
            },

            deleteBlueprintTask: (phaseIndex, taskIndex, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => {
                    const phases = [...(blueprint.phases ?? [])]
                    const phase = phases[phaseIndex]
                    if (!phase) return blueprint
                    phases[phaseIndex] = {
                        ...phase,
                        tasks: (phase.tasks ?? []).filter((_, index) => index !== taskIndex),
                    }
                    return { ...blueprint, phases }
                }, eventSummary ?? '项目经理删除了任务')
            },

            deleteBlueprintSubtask: (phaseIndex, taskIndex, subtaskIndex, eventSummary) => {
                commitBlueprintUpdate(get, (blueprint) => {
                    const phases = [...(blueprint.phases ?? [])]
                    const phase = phases[phaseIndex]
                    const task = phase?.tasks?.[taskIndex]
                    if (!phase || !task) return blueprint
                    const tasks = [...(phase.tasks ?? [])]
                    tasks[taskIndex] = {
                        ...task,
                        subtasks: (task.subtasks ?? []).filter((_, index) => index !== subtaskIndex),
                    }
                    phases[phaseIndex] = { ...phase, tasks }
                    return { ...blueprint, phases }
                }, eventSummary ?? '项目经理删除了子任务')
            },

            setStatus: (status, eventSummary) => {
                const existing = get().session
                if (!existing) {
                    return
                }

                set({
                    session: {
                        ...existing,
                        status,
                        lastEventSummary: eventSummary ?? existing.lastEventSummary,
                        updatedAt: Date.now(),
                    },
                })
            },

            pauseSession: (eventSummary) => {
                get().setStatus('PAUSED', eventSummary ?? '规划已暂停，可稍后继续')
            },

            resumeSession: (eventSummary) => {
                get().setStatus('ACTIVE', eventSummary ?? '已恢复项目规划')
            },

            markApplied: (projectId, eventSummary) => {
                const existing = get().session
                if (!existing) {
                    return
                }

                set({
                    session: {
                        ...existing,
                        projectId: projectId ?? existing.projectId,
                        status: 'APPLIED',
                        lastEventSummary: eventSummary ?? '蓝图已写入项目结构',
                        updatedAt: Date.now(),
                    },
                })
            },

            discardSession: (eventSummary) => {
                const existing = get().session
                if (!existing) {
                    return
                }

                set({
                    session: {
                        ...existing,
                        status: 'DISCARDED',
                        lastEventSummary: eventSummary ?? '规划已放弃',
                        updatedAt: Date.now(),
                    },
                })
            },

            clearSession: () => {
                set({ session: null })
            },
        }),
        {
            name: 'startnoow-planning-session-v1',
            storage: createJSONStorage(getPlanningSessionStorage),
            partialize: (state) => ({
                session: state.session,
            }),
            version: 1,
        }
    )
)

export function getPlanningBlueprintStats(blueprint: PlanningBlueprint | null | undefined) {
    const phases = blueprint?.phases ?? []
    const phaseCount = phases.length
    const taskCount = phases.reduce((sum, phase) => sum + (phase.tasks?.length ?? 0), 0)
    const subtaskCount = phases.reduce(
        (sum, phase) => sum + (phase.tasks ?? []).reduce((taskSum, task) => taskSum + (task.subtasks?.length ?? 0), 0),
        0
    )

    return {
        phaseCount,
        taskCount,
        subtaskCount,
    }
}
