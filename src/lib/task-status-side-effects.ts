import { generateText } from 'ai'
import type { Prisma, ProjectHealth, TaskStatus } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ACTIVITY_ACTIONS, STATUS_LABELS } from '@/lib/constants/task-constants'
import {
    emitPhaseUpdated,
    emitProjectUpdatePosted,
    emitTaskStatusChanged,
} from '@/lib/realtime/emitter'
import { createModelInstance } from '@/lib/ai/config'

const TASK_DONE_STATUS: TaskStatus = 'DONE'
const PHASE_COMPLETED_STATUS = 'COMPLETED'
const SYSTEM_ACTOR_NAME = 'StartNoow'

type TaskStatusSideEffectTask = {
    id: string
    title?: string | null
    status: TaskStatus
    projectId: string | null
    workspaceId: string
    parentId: string | null
    phaseId: string | null
}

type TaskStatusSideEffectInput = {
    tasks: TaskStatusSideEffectTask[]
    actorId?: string | null
    actorName?: string | null
    db?: Prisma.TransactionClient | typeof prisma
}

type PhaseCompletionSnapshot = {
    phase: {
        id: string
        name: string
        projectId: string
        status: string
        project: {
            id: string
            name: string
            health: ProjectHealth
            workspaceId: string
        }
    }
    tasks: Array<{
        id: string
        title: string
        status: TaskStatus
        priority: string
        dueDate: Date | null
        parentId: string | null
    }>
}

function unique<T>(values: T[]): T[] {
    return [...new Set(values)]
}

function getActor(input: TaskStatusSideEffectInput) {
    return {
        actorId: input.actorId ?? 'system',
        actorName: input.actorName ?? SYSTEM_ACTOR_NAME,
    }
}

function stripHtml(value: string | null | undefined): string {
    return (value ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

function buildFallbackPhaseSummary(snapshot: PhaseCompletionSnapshot): string {
    const rootTasks = snapshot.tasks.filter(task => !task.parentId)
    const subtaskCount = snapshot.tasks.length - rootTasks.length
    const taskTitles = rootTasks.slice(0, 5).map(task => `「${task.title}」`).join('、')
    const taskLine = taskTitles
        ? `本阶段完成了 ${taskTitles}${rootTasks.length > 5 ? ` 等 ${rootTasks.length} 个主要任务` : ''}。`
        : '本阶段的任务已全部完成。'
    const subtaskLine = subtaskCount > 0 ? `同时关闭了 ${subtaskCount} 个子任务。` : ''

    return `<p>${snapshot.phase.name}阶段已完成。</p><p>${taskLine}${subtaskLine}项目可以进入下一阶段检查和推进。</p>`
}

async function generatePhaseSummary(snapshot: PhaseCompletionSnapshot): Promise<string> {
    if (!process.env.DASHSCOPE_API_KEY && !process.env.QWEN_API_KEY && !process.env.DEEPSEEK_API_KEY && !process.env.OPENAI_API_KEY) {
        return buildFallbackPhaseSummary(snapshot)
    }

    try {
        const stack = process.env.AI_REGION === 'GLOBAL' ? 'GLOBAL' : 'CN'
        const modelRole = 'router'
        const model = createModelInstance(modelRole, stack)

        const rootTasks = snapshot.tasks.filter(task => !task.parentId)
        const subtasks = snapshot.tasks.filter(task => task.parentId)
        const prompt = [
            '请为一个刚完成的项目阶段生成项目更新内容。',
            '',
            '要求：',
            '1. 第一句必须是“xxx阶段已完成。”',
            '2. 用中文输出，语气专业、简洁。',
            '3. 输出 2 个 HTML 段落即可，只允许 <p> 标签。',
            '4. 不要编造未提供的信息，不要使用 Markdown。',
            '',
            `项目：${snapshot.phase.project.name}`,
            `阶段：${snapshot.phase.name}`,
            `主要任务：${rootTasks.map(task => task.title).join('；') || '无'}`,
            `子任务数量：${subtasks.length}`,
        ].join('\n')

        const result = await generateText({
            model,
            prompt,
            temperature: 0.3,
        })

        const text = result.text.trim()
        if (!text) {
            return buildFallbackPhaseSummary(snapshot)
        }

        return text
            .replace(/^```(?:html)?/i, '')
            .replace(/```$/i, '')
            .trim()
    } catch (error) {
        console.error('[TaskStatusSideEffects] Failed to generate phase summary:', error)
        return buildFallbackPhaseSummary(snapshot)
    }
}

async function recordSystemTaskStatusActivity(
    db: Prisma.TransactionClient | typeof prisma,
    taskId: string,
    actorId: string,
    oldStatus: TaskStatus,
    newStatus: TaskStatus
) {
    await db.taskActivity.create({
        data: {
            taskId,
            userId: actorId,
            action: ACTIVITY_ACTIONS.STATUS_CHANGED,
            field: 'status',
            oldValue: STATUS_LABELS[oldStatus] || oldStatus,
            newValue: STATUS_LABELS[newStatus] || newStatus,
        },
    }).catch(error => {
        console.error('[TaskStatusSideEffects] Failed to record parent status activity:', error)
    })
}

async function completeEligibleParentTasks(
    db: Prisma.TransactionClient | typeof prisma,
    input: TaskStatusSideEffectInput
) {
    const { actorId, actorName } = getActor(input)
    const parentIds = unique(
        input.tasks
            .filter(task => task.parentId && task.status === TASK_DONE_STATUS)
            .map(task => task.parentId as string)
    )

    if (parentIds.length === 0) {
        return []
    }

    const parents = await db.task.findMany({
        where: {
            id: { in: parentIds },
            deletedAt: null,
            status: { notIn: ['DONE', 'ARCHIVED', 'DELETED'] },
        },
        select: {
            id: true,
            status: true,
            projectId: true,
            workspaceId: true,
            subtasks: {
                where: {
                    deletedAt: null,
                    status: { notIn: ['ARCHIVED', 'DELETED'] },
                },
                select: {
                    id: true,
                    status: true,
                },
            },
        },
    })

    const completedParents: TaskStatusSideEffectTask[] = []

    for (const parent of parents) {
        if (parent.subtasks.length === 0 || parent.subtasks.some(subtask => subtask.status !== TASK_DONE_STATUS)) {
            continue
        }

        const updatedParent = await db.task.update({
            where: { id: parent.id },
            data: { status: TASK_DONE_STATUS },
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

        await recordSystemTaskStatusActivity(
            db,
            parent.id,
            actorId,
            parent.status,
            TASK_DONE_STATUS
        )

        emitTaskStatusChanged(
            parent.id,
            parent.projectId,
            parent.workspaceId,
            actorId,
            actorName,
            parent.status,
            TASK_DONE_STATUS,
            { db }
        ).catch(error => {
            console.error('[Realtime] Failed to emit auto parent task status changed:', error)
        })

        completedParents.push(updatedParent)
    }

    return completedParents
}

async function loadPhaseCompletionSnapshot(
    db: Prisma.TransactionClient | typeof prisma,
    phaseId: string
): Promise<PhaseCompletionSnapshot | null> {
    const phase = await db.projectPhase.findUnique({
        where: { id: phaseId },
        select: {
            id: true,
            name: true,
            projectId: true,
            status: true,
            project: {
                select: {
                    id: true,
                    name: true,
                    health: true,
                    workspaceId: true,
                },
            },
        },
    })

    if (!phase) {
        return null
    }

    const tasks = await db.task.findMany({
        where: {
            phaseId,
            deletedAt: null,
            status: { notIn: ['ARCHIVED', 'DELETED'] },
        },
        select: {
            id: true,
            title: true,
            status: true,
            priority: true,
            dueDate: true,
            parentId: true,
        },
        orderBy: [
            { parentId: 'asc' },
            { createdAt: 'asc' },
        ],
    })

    return { phase, tasks }
}

async function completeEligiblePhases(
    db: Prisma.TransactionClient | typeof prisma,
    input: TaskStatusSideEffectInput
) {
    const { actorId, actorName } = getActor(input)
    const phaseIds = unique(
        input.tasks
            .filter(task => task.phaseId && task.status === TASK_DONE_STATUS)
            .map(task => task.phaseId as string)
    )

    for (const phaseId of phaseIds) {
        const snapshot = await loadPhaseCompletionSnapshot(db, phaseId)
        if (!snapshot) {
            continue
        }

        const activeTasks = snapshot.tasks
        if (
            snapshot.phase.status === PHASE_COMPLETED_STATUS ||
            activeTasks.length === 0 ||
            activeTasks.some(task => task.status !== TASK_DONE_STATUS)
        ) {
            continue
        }

        const [updatedPhase, content] = await Promise.all([
            db.projectPhase.update({
                where: { id: phaseId },
                data: { status: PHASE_COMPLETED_STATUS },
            }),
            generatePhaseSummary(snapshot),
        ])

        const update = await db.projectUpdate.create({
            data: {
                projectId: snapshot.phase.projectId,
                authorId: actorId,
                health: snapshot.phase.project.health,
                content,
            },
        })

        await db.projectActivity.create({
            data: {
                projectId: snapshot.phase.projectId,
                userId: actorId,
                action: 'PHASE_UPDATED',
                field: 'status',
                oldValue: snapshot.phase.status,
                newValue: PHASE_COMPLETED_STATUS,
                metadata: {
                    phaseId,
                    phaseName: snapshot.phase.name,
                    automatic: true,
                    updateId: update.id,
                },
            },
        }).catch(error => {
            console.error('[TaskStatusSideEffects] Failed to record phase completion activity:', error)
        })

        emitPhaseUpdated(
            phaseId,
            snapshot.phase.projectId,
            actorId,
            actorName,
            updatedPhase.name,
            { db }
        ).catch(error => {
            console.error('[Realtime] Failed to emit auto phase updated:', error)
        })

        emitProjectUpdatePosted(
            snapshot.phase.projectId,
            update.id,
            actorId,
            actorName,
            snapshot.phase.project.health,
            { db }
        ).catch(error => {
            console.error('[Realtime] Failed to emit auto phase completion update:', error)
        })
    }
}

export async function applyTaskStatusSideEffects(input: TaskStatusSideEffectInput) {
    const db = input.db ?? prisma
    const changedTasks = input.tasks.filter(task => task.status === TASK_DONE_STATUS)
    if (changedTasks.length === 0) {
        return
    }

    const completedParents = await completeEligibleParentTasks(db, {
        ...input,
        tasks: changedTasks,
    })

    await completeEligiblePhases(db, {
        ...input,
        tasks: [...changedTasks, ...completedParents],
    })
}
