"use server"

import { prisma } from "@/lib/prisma"
import { createWorkspace } from "./workspace"
import { getCurrentDbUser, STALE_SESSION_MESSAGE } from "@/lib/current-user"

/**
 * 完成用户引导
 * 创建工作空间并标记引导完成
 */
export async function completeOnboarding(data: {
    companyName: string
    companyShortName: string
}): Promise<{
    success: boolean
    message: string
    workspaceId?: string
}> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { success: false, message: STALE_SESSION_MESSAGE }
    }

    try {
        // 1. 创建工作空间
        const workspaceResult = await createWorkspace({
            name: data.companyShortName, // 使用简称作为工作空间名称（显示在侧边栏）
            displayName: data.companyName, // 企业全称
        })

        if (!workspaceResult.success) {
            return {
                success: false,
                message: workspaceResult.message || "创建团队失败",
            }
        }

        // 2. 标记用户引导完成
        await prisma.user.update({
            where: { id: userId },
            data: {
                onboardingCompleted: true,
                // 如果用户还没有默认工作空间，设置新创建的工作空间为默认
                defaultWorkspaceId: workspaceResult.workspace?.id,
            },
        })

        return {
            success: true,
            message: "引导完成",
            workspaceId: workspaceResult.workspace?.id,
        }
    } catch (error) {
        console.error("Failed to complete onboarding:", error)
        return {
            success: false,
            message: error instanceof Error ? error.message : "引导完成失败",
        }
    }
}

/**
 * 检查用户是否完成引导
 */
export async function checkOnboardingStatus(): Promise<{
    completed: boolean
}> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { completed: false }
    }

    try {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { onboardingCompleted: true },
        })

        return { completed: user?.onboardingCompleted ?? false }
    } catch (error) {
        console.error("Failed to check onboarding status:", error)
        return { completed: false }
    }
}

/**
 * 跳过引导（仅用于特殊情况，如管理员创建的用户）
 */
export async function skipOnboarding(): Promise<{
    success: boolean
    message: string
}> {
    const currentUser = await getCurrentDbUser()
    const userId = currentUser?.id

    if (!userId) {
        return { success: false, message: STALE_SESSION_MESSAGE }
    }

    try {
        await prisma.user.update({
            where: { id: userId },
            data: { onboardingCompleted: true },
        })

        return { success: true, message: "已跳过引导" }
    } catch (error) {
        console.error("Failed to skip onboarding:", error)
        return { success: false, message: "操作失败" }
    }
}
