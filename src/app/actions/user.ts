'use server'

import { prisma } from '@/lib/prisma'
import { auth } from '@/auth'
import { sendEmailVerificationCode } from '@/lib/email'
import { revalidatePath } from 'next/cache'

interface ActionResult {
    success: boolean
    message: string
}

/**
 * 发送更换邮箱验证码
 */
export async function sendChangeEmailVerification(newEmail: string): Promise<ActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    // 简单验证邮箱格式
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(newEmail)) {
        return { success: false, message: '邮箱格式不正确' }
    }

    // 检查邮箱是否已被占用
    const existingUser = await prisma.user.findUnique({
        where: { email: newEmail }
    })

    if (existingUser) {
        return { success: false, message: '该邮箱已被注册' }
    }

    // 生成验证码
    const code = Math.floor(100000 + Math.random() * 900000).toString()
    const expires = new Date(Date.now() + 10 * 60 * 1000) // 10分钟有效

    try {
        // 保存验证码 (使用 upsert 覆盖旧的)
        await prisma.emailVerificationCode.upsert({
            where: { email: newEmail },
            update: {
                code,
                expires,
                createdAt: new Date()
            },
            create: {
                email: newEmail,
                code,
                expires
            }
        })

        // 发送邮件
        const sendResult = await sendEmailVerificationCode(newEmail, code)
        if (!sendResult.success) {
            return { success: false, message: sendResult.message }
        }

        return { success: true, message: '验证码已发送' }
    } catch (error) {
        console.error('Send verification code error:', error)
        return { success: false, message: '发送验证码失败' }
    }
}

/**
 * 验证代码并更新邮箱
 */
export async function verifyAndUpdateEmail(newEmail: string, code: string): Promise<ActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '未登录' }
    }

    try {
        // 查找验证码
        const record = await prisma.emailVerificationCode.findUnique({
            where: { email: newEmail }
        })

        if (!record) {
            return { success: false, message: '验证码不存在或已过期' }
        }

        if (record.code !== code) {
            return { success: false, message: '验证码错误' }
        }

        if (record.expires < new Date()) {
            return { success: false, message: '验证码已过期' }
        }

        // 再次检查邮箱是否已被占用 (防止并发注册)
        const existingUser = await prisma.user.findUnique({
            where: { email: newEmail }
        })
        if (existingUser) {
            return { success: false, message: '该邮箱已被注册' }
        }

        // 更新用户邮箱
        await prisma.user.update({
            where: { id: session.user.id },
            data: { email: newEmail }
        })

        // 删除验证码
        await prisma.emailVerificationCode.delete({
            where: { email: newEmail }
        })

        revalidatePath('/settings')
        revalidatePath('/dashboard')

        return { success: true, message: '邮箱已更新' }
    } catch (error) {
        console.error('Update email error:', error)
        return { success: false, message: '更新邮箱失败' }
    }
}
