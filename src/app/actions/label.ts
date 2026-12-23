'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import type { LabelData } from '@/lib/constants/label-constants'
import {
    withDynamicPermission,
    type AuthContext,
} from '@/lib/permissions/with-permission'
import { auth } from '@/auth'
import { checkWorkspacePermission } from '@/lib/permissions/permission'

export type { LabelData }

// ============================================
// 辅助函数：从 labelId 获取 workspaceId
// ============================================
async function getLabelWorkspaceId(id: string): Promise<{ type: 'workspace'; id: string }> {
    const label = await prisma.label.findUnique({
        where: { id },
        select: { workspaceId: true },
    })
    if (!label) {
        throw new Error('标签不存在')
    }
    return { type: 'workspace', id: label.workspaceId }
}

// ============================================
// 创建标签 - SETTINGS CREATE 或 PROJECT CREATE
// 允许有项目创建权限的用户在创建项目时也能创建标签
// ============================================
export async function createLabel(
    workspaceId: string,
    name: string,
    color: string
): Promise<{ success: boolean; label?: LabelData; message?: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    // 检查权限：SETTINGS CREATE 或 PROJECT CREATE
    const hasSettingsPermission = await checkWorkspacePermission(
        session.user.id,
        workspaceId,
        'SETTINGS',
        'CREATE'
    )
    const hasProjectPermission = await checkWorkspacePermission(
        session.user.id,
        workspaceId,
        'PROJECT',
        'CREATE'
    )

    if (!hasSettingsPermission && !hasProjectPermission) {
        return { success: false, message: '没有权限创建标签' }
    }

    try {
        const label = await prisma.label.create({
            data: { workspaceId, name: name.trim(), color },
        })

        revalidatePath('/dashboard')
        return { success: true, label }
    } catch (error) {
        if ((error as { code?: string }).code === 'P2002') {
            return { success: false, message: '标签名称已存在' }
        }
        return { success: false, message: '创建标签失败' }
    }
}

// ============================================
// 获取标签列表 - 无需权限检查（只读）
// ============================================
export async function getLabels(workspaceId: string): Promise<LabelData[]> {
    const labels = await prisma.label.findMany({
        where: { workspaceId },
        orderBy: { name: 'asc' },
    })
    return labels
}

// ============================================
// 更新标签 - SETTINGS UPDATE
// ============================================
export const updateLabel = withDynamicPermission(
    'SETTINGS',
    'UPDATE',
    // 从 labelId 查询 workspaceId
    (id: string, _data: { name?: string; color?: string }) => getLabelWorkspaceId(id),
    // 业务逻辑
    async (
        _ctx: AuthContext,
        id: string,
        data: { name?: string; color?: string }
    ): Promise<{ success: boolean; message?: string }> => {
        try {
            await prisma.label.update({
                where: { id },
                data: { name: data.name?.trim(), color: data.color },
            })
            revalidatePath('/dashboard')
            return { success: true }
        } catch (error) {
            return { success: false, message: '更新标签失败' }
        }
    }
)

// ============================================
// 删除标签 - SETTINGS DELETE 或 PROJECT CREATE
// 允许有项目创建权限的用户在创建项目时也能删除标签
// ============================================
export async function deleteLabel(
    id: string
): Promise<{ success: boolean; message?: string }> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    // 获取标签所属的 workspaceId
    const label = await prisma.label.findUnique({
        where: { id },
        select: { workspaceId: true },
    })
    if (!label) {
        return { success: false, message: '标签不存在' }
    }

    // 检查权限：SETTINGS DELETE 或 PROJECT CREATE
    const hasSettingsPermission = await checkWorkspacePermission(
        session.user.id,
        label.workspaceId,
        'SETTINGS',
        'DELETE'
    )
    const hasProjectPermission = await checkWorkspacePermission(
        session.user.id,
        label.workspaceId,
        'PROJECT',
        'CREATE'
    )

    if (!hasSettingsPermission && !hasProjectPermission) {
        return { success: false, message: '没有权限删除标签' }
    }

    try {
        await prisma.label.delete({ where: { id } })
        revalidatePath('/dashboard')
        return { success: true }
    } catch (error) {
        return { success: false, message: '删除标签失败' }
    }
}
