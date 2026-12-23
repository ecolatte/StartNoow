'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import type { TaskStatus, TaskPriority } from '@prisma/client'
import {
    withWorkspacePermission,
    withDynamicPermission,
    type AuthContext,
} from '@/lib/permissions/with-permission'

// ============================================
// 任务模板 API
// ============================================

export interface TaskTemplateData {
  id: string
  workspaceId: string
  name: string
  description: string | null
  icon: string | null
  titleTemplate: string | null
  bodyTemplate: string | null
  defaultStatus: TaskStatus
  defaultPriority: TaskPriority
  isDefault: boolean
  usageCount: number
  createdAt: Date
  creator?: {
    id: string
    name: string | null
  } | null
}

interface CreateTemplateData {
  name: string
  description?: string
  icon?: string
  titleTemplate?: string
  bodyTemplate?: string
  defaultStatus?: TaskStatus
  defaultPriority?: TaskPriority
  isDefault?: boolean
}

interface UpdateTemplateData {
  name?: string
  description?: string
  icon?: string
  titleTemplate?: string
  bodyTemplate?: string
  defaultStatus?: TaskStatus
  defaultPriority?: TaskPriority
  isDefault?: boolean
}

// ============================================
// 辅助函数
// ============================================
async function getTemplateWorkspaceId(templateId: string): Promise<{ type: 'workspace'; id: string }> {
    const template = await prisma.taskTemplate.findUnique({
        where: { id: templateId },
        select: { workspaceId: true },
    })
    if (!template) {
        throw new Error('模板不存在')
    }
    return { type: 'workspace', id: template.workspaceId }
}

async function getTaskWorkspaceId(taskId: string): Promise<{ type: 'workspace'; id: string }> {
    const task = await prisma.task.findUnique({
        where: { id: taskId },
        select: { workspaceId: true },
    })
    if (!task) {
        throw new Error('任务不存在')
    }
    return { type: 'workspace', id: task.workspaceId }
}

// ============================================
// 获取工作区的所有模板 - 无需权限检查（只读）
// ============================================
export async function getTaskTemplates(workspaceId: string): Promise<TaskTemplateData[]> {
  try {
    const templates = await prisma.taskTemplate.findMany({
      where: { workspaceId },
      include: {
        creator: {
          select: { id: true, name: true },
        },
      },
      orderBy: [
        { isDefault: 'desc' },
        { usageCount: 'desc' },
        { name: 'asc' },
      ],
    })

    return templates
  } catch (error) {
    console.error('Get task templates error:', error)
    return []
  }
}

// ============================================
// 获取单个模板 - 无需权限检查（只读）
// ============================================
export async function getTaskTemplate(templateId: string): Promise<TaskTemplateData | null> {
  try {
    const template = await prisma.taskTemplate.findUnique({
      where: { id: templateId },
      include: {
        creator: {
          select: { id: true, name: true },
        },
      },
    })

    return template
  } catch (error) {
    console.error('Get task template error:', error)
    return null
  }
}

// ============================================
// 创建模板 - SETTINGS CREATE
// ============================================
export const createTaskTemplate = withWorkspacePermission(
  'SETTINGS',
  'CREATE',
  (workspaceId: string, _data: CreateTemplateData) => workspaceId,
  async (ctx: AuthContext, workspaceId: string, data: CreateTemplateData) => {
    try {
      // 如果设为默认，取消其他默认模板
      if (data.isDefault) {
        await prisma.taskTemplate.updateMany({
          where: { workspaceId, isDefault: true },
          data: { isDefault: false },
        })
      }

      const template = await prisma.taskTemplate.create({
        data: {
          workspaceId,
          creatorId: ctx.userId,
          name: data.name,
          description: data.description,
          icon: data.icon,
          titleTemplate: data.titleTemplate,
          bodyTemplate: data.bodyTemplate,
          defaultStatus: data.defaultStatus || 'TODO',
          defaultPriority: data.defaultPriority || 'NONE',
          isDefault: data.isDefault || false,
        },
      })

      revalidatePath('/')
      return { success: true, template }
    } catch (error) {
      console.error('Create task template error:', error)
      return { success: false, message: '创建模板失败' }
    }
  }
)

// ============================================
// 更新模板 - SETTINGS UPDATE
// ============================================
export const updateTaskTemplate = withDynamicPermission(
  'SETTINGS',
  'UPDATE',
  (templateId: string, _data: UpdateTemplateData) => getTemplateWorkspaceId(templateId),
  async (_ctx: AuthContext, templateId: string, data: UpdateTemplateData) => {
    try {
      const existing = await prisma.taskTemplate.findUnique({
        where: { id: templateId },
      })

      if (!existing) {
        return { success: false, message: '模板不存在' }
      }

      // 如果设为默认，取消其他默认模板
      if (data.isDefault) {
        await prisma.taskTemplate.updateMany({
          where: { workspaceId: existing.workspaceId, isDefault: true, id: { not: templateId } },
          data: { isDefault: false },
        })
      }

      const template = await prisma.taskTemplate.update({
        where: { id: templateId },
        data,
      })

      revalidatePath('/')
      return { success: true, template }
    } catch (error) {
      console.error('Update task template error:', error)
      return { success: false, message: '更新模板失败' }
    }
  }
)

// ============================================
// 删除模板 - SETTINGS DELETE
// ============================================
export const deleteTaskTemplate = withDynamicPermission(
  'SETTINGS',
  'DELETE',
  (templateId: string) => getTemplateWorkspaceId(templateId),
  async (_ctx: AuthContext, templateId: string) => {
    try {
      await prisma.taskTemplate.delete({
        where: { id: templateId },
      })

      revalidatePath('/')
      return { success: true }
    } catch (error) {
      console.error('Delete task template error:', error)
      return { success: false, message: '删除模板失败' }
    }
  }
)

// ============================================
// 应用模板 - 无需权限检查（只是增加使用次数）
// ============================================
export async function applyTaskTemplate(templateId: string) {
  try {
    const template = await prisma.taskTemplate.update({
      where: { id: templateId },
      data: { usageCount: { increment: 1 } },
    })

    return {
      success: true,
      data: {
        title: template.titleTemplate || '',
        description: template.bodyTemplate || '',
        status: template.defaultStatus,
        priority: template.defaultPriority,
      },
    }
  } catch (error) {
    console.error('Apply task template error:', error)
    return { success: false, message: '应用模板失败' }
  }
}

// ============================================
// 从现有任务创建模板 - SETTINGS CREATE
// ============================================
export const createTemplateFromTask = withDynamicPermission(
  'SETTINGS',
  'CREATE',
  (taskId: string, _templateName: string) => getTaskWorkspaceId(taskId),
  async (ctx: AuthContext, taskId: string, templateName: string) => {
    try {
      const task = await prisma.task.findUnique({
        where: { id: taskId },
      })

      if (!task) {
        return { success: false, message: '任务不存在' }
      }

      const template = await prisma.taskTemplate.create({
        data: {
          workspaceId: task.workspaceId,
          creatorId: ctx.userId,
          name: templateName,
          bodyTemplate: task.description,
          defaultStatus: task.status,
          defaultPriority: task.priority,
        },
      })

      revalidatePath('/')
      return { success: true, template }
    } catch (error) {
      console.error('Create template from task error:', error)
      return { success: false, message: '创建模板失败' }
    }
  }
)
