'use server'

import { prisma } from '@/lib/prisma'
import { sendSms } from '@/lib/sms'
import { sendEmailVerificationCode } from '@/lib/email'
import bcrypt from 'bcryptjs'
import { deliverPendingWorkspaceInvitationsToUser } from '@/lib/workspace-invitations'

/**
 * 生成6位随机数字验证码
 */
function generateCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString()
}

/**
 * 发送验证码
 */
export async function sendVerificationCode(phone: string): Promise<{ success: boolean; message: string }> {
    // 验证手机号格式
    if (!/^1[3-9]\d{9}$/.test(phone)) {
        return { success: false, message: '请输入正确的手机号' }
    }

    // 检查是否频繁发送（1分钟内只能发一次）
    const existingCode = await prisma.verificationCode.findUnique({
        where: { phone },
    })

    if (existingCode) {
        const timeSinceCreated = Date.now() - existingCode.createdAt.getTime()
        if (timeSinceCreated < 60 * 1000) {
            return { success: false, message: '请稍后再试' }
        }
    }

    // 生成验证码
    const code = generateCode()
    const expires = new Date(Date.now() + 5 * 60 * 1000) // 5分钟后过期

    try {
        // 存储验证码（使用 upsert）
        await prisma.verificationCode.upsert({
            where: { phone },
            update: {
                code,
                expires,
                createdAt: new Date(),
            },
            create: {
                phone,
                code,
                expires,
            },
        })
    } catch (error) {
        console.error('[sendVerificationCode] 数据库写入失败:', error)
        return { success: false, message: '验证码存储失败' }
    }

    // 发送短信
    const result = await sendSms(phone, code)

    return result
}

/**
 * 发送邮箱验证码
 */
export async function sendEmailCode(email: string): Promise<{ success: boolean; message: string }> {
    // 验证邮箱格式
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
        return { success: false, message: '请输入正确的邮箱地址' }
    }

    // 检查邮箱是否已注册
    const existingUser = await prisma.user.findFirst({
        where: { email },
    })
    if (existingUser) {
        return { success: false, message: '该邮箱已注册，请直接登录' }
    }

    // 检查是否频繁发送（1分钟内只能发一次）
    const existingCode = await prisma.emailVerificationCode.findUnique({
        where: { email },
    })

    if (existingCode) {
        const timeSinceCreated = Date.now() - existingCode.createdAt.getTime()
        if (timeSinceCreated < 60 * 1000) {
            return { success: false, message: '请稍后再试' }
        }
    }

    // 生成验证码
    const code = generateCode()
    const expires = new Date(Date.now() + 10 * 60 * 1000) // 10分钟后过期

    try {
        // 存储验证码（使用 upsert）
        await prisma.emailVerificationCode.upsert({
            where: { email },
            update: {
                code,
                expires,
                createdAt: new Date(),
            },
            create: {
                email,
                code,
                expires,
            },
        })
    } catch (error) {
        console.error('[sendEmailCode] 数据库写入失败:', error)
        return { success: false, message: '验证码存储失败' }
    }

    // 发送邮件
    const result = await sendEmailVerificationCode(email, code)

    return result
}

/**
 * 发送邮箱验证码（登录流程专用）
 * 用于判断用户是否存在，如果不存在则发送验证码
 */
export async function sendEmailCodeForLogin(email: string): Promise<{ success: boolean; message: string; isExistingUser?: boolean }> {
    // 验证邮箱格式
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
        return { success: false, message: '请输入正确的邮箱地址' }
    }

    // 检查邮箱是否已注册
    const existingUser = await prisma.user.findFirst({
        where: { email },
    })
    if (existingUser) {
        // 用户已存在，返回标记让前端显示密码错误
        return { success: false, message: '密码错误', isExistingUser: true }
    }

    // 检查是否频繁发送（1分钟内只能发一次）
    const existingCode = await prisma.emailVerificationCode.findUnique({
        where: { email },
    })

    if (existingCode) {
        const timeSinceCreated = Date.now() - existingCode.createdAt.getTime()
        if (timeSinceCreated < 60 * 1000) {
            return { success: false, message: '请稍后再试' }
        }
    }

    // 生成验证码
    const code = generateCode()
    const expires = new Date(Date.now() + 10 * 60 * 1000) // 10分钟后过期

    try {
        // 存储验证码（使用 upsert）
        await prisma.emailVerificationCode.upsert({
            where: { email },
            update: {
                code,
                expires,
                createdAt: new Date(),
            },
            create: {
                email,
                code,
                expires,
            },
        })
    } catch (error) {
        console.error('[sendEmailCodeForLogin] 数据库写入失败:', error)
        return { success: false, message: '验证码存储失败' }
    }

    // 发送邮件
    const result = await sendEmailVerificationCode(email, code)

    return result
}

/**
 * 简化邮箱注册（无需邀请码）
 * @param email 邮箱
 * @param code 验证码
 * @param password 密码
 */
export async function registerWithEmailSimple(
    email: string,
    code: string,
    password: string
): Promise<{ success: boolean; message: string }> {
    // 验证邮箱格式
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
        return { success: false, message: '请输入正确的邮箱地址' }
    }

    // 验证密码长度
    if (password.length < 6) {
        return { success: false, message: '密码长度至少6位' }
    }

    // 查询验证码
    const verificationCode = await prisma.emailVerificationCode.findUnique({
        where: { email },
    })

    if (!verificationCode) {
        return { success: false, message: '验证码不存在，请重新获取' }
    }

    // 验证是否过期
    if (verificationCode.expires < new Date()) {
        return { success: false, message: '验证码已过期，请重新获取' }
    }

    // 验证码是否正确
    if (verificationCode.code !== code) {
        return { success: false, message: '验证码错误' }
    }

    // 检查邮箱是否已注册
    const existingUser = await prisma.user.findUnique({
        where: { email },
    })

    if (existingUser) {
        return { success: false, message: '该邮箱已注册，请直接登录' }
    }

    // 加密密码
    const passwordHash = await bcrypt.hash(password, 10)

    // 自动生成昵称（从邮箱提取）
    const autoName = email.split('@')[0]

    try {
        // 创建用户（默认 FREE 计划）
        const user = await prisma.user.create({
            data: {
                email,
                name: autoName,
                passwordHash,
                plan: 'FREE',
            },
        })

        // 删除使用的验证码
        await prisma.emailVerificationCode.delete({
            where: { email },
        })

        try {
            await deliverPendingWorkspaceInvitationsToUser({
                userId: user.id,
                email: user.email,
                phone: user.phone,
            })
        } catch (deliveryError) {
            console.error('Failed to deliver pending invitations after email registration:', deliveryError)
        }

        return { success: true, message: '注册成功' }
    } catch (error) {
        console.error('Email registration error:', error)
        return { success: false, message: '注册失败，请稍后重试' }
    }
}


/**
 * 邮箱注册
 * @param email 邮箱
 * @param code 验证码
 * @param password 密码
 * @param inviteCode 邀请码
 */
export async function registerWithEmail(
    email: string,
    code: string,
    password: string,
    inviteCode: string
): Promise<{ success: boolean; message: string }> {
    // 验证邮箱格式
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
        return { success: false, message: '请输入正确的邮箱地址' }
    }

    // 验证密码长度
    if (password.length < 6) {
        return { success: false, message: '密码长度至少6位' }
    }

    // 验证邀请码
    if (!inviteCode?.trim()) {
        return { success: false, message: '请输入邀请码' }
    }

    // 查询邀请码
    const activationCode = await prisma.activationCode.findUnique({
        where: { code: inviteCode.trim() },
    })

    if (!activationCode) {
        return { success: false, message: '邀请码无效' }
    }

    // 检查邀请码是否过期
    if (activationCode.expiresAt && activationCode.expiresAt < new Date()) {
        return { success: false, message: '邀请码已过期' }
    }

    // 检查邀请码使用次数
    if (activationCode.usedCount >= activationCode.maxUses) {
        return { success: false, message: '邀请码已达到最大使用次数' }
    }

    // 查询验证码
    const verificationCode = await prisma.emailVerificationCode.findUnique({
        where: { email },
    })

    if (!verificationCode) {
        return { success: false, message: '验证码不存在，请重新获取' }
    }

    // 验证是否过期
    if (verificationCode.expires < new Date()) {
        return { success: false, message: '验证码已过期，请重新获取' }
    }

    // 验证码是否正确
    if (verificationCode.code !== code) {
        return { success: false, message: '验证码错误' }
    }

    // 检查邮箱是否已注册
    const existingUser = await prisma.user.findUnique({
        where: { email },
    })

    if (existingUser) {
        return { success: false, message: '该邮箱已注册，请直接登录' }
    }

    // 加密密码
    const passwordHash = await bcrypt.hash(password, 10)

    // 自动生成昵称（从邮箱提取）
    const autoName = email.split('@')[0]

    try {
        // 使用事务创建用户（不再自动创建工作空间，用户需要手动创建）
        const user = await prisma.$transaction(async (tx) => {
            // 1. 创建用户（根据邀请码设置订阅计划）
            const createdUser = await tx.user.create({
                data: {
                    email,
                    name: autoName,
                    passwordHash,
                    plan: activationCode.plan, // 根据邀请码设置订阅计划
                    planExpiresAt: activationCode.expiresAt, // 设置过期时间（如果有）
                },
            })

            // 2. 更新邀请码使用次数
            await tx.activationCode.update({
                where: { id: activationCode.id },
                data: { usedCount: { increment: 1 } },
            })

            // 3. 记录邀请码使用
            await tx.activationCodeUsage.create({
                data: {
                    codeId: activationCode.id,
                    userId: user.id,
                    planBefore: 'FREE',
                    planAfter: activationCode.plan,
                },
            })

            return createdUser
        })

        // 删除使用的验证码
        await prisma.emailVerificationCode.delete({
            where: { email },
        })

        try {
            await deliverPendingWorkspaceInvitationsToUser({
                userId: user.id,
                email: user.email,
                phone: user.phone,
            })
        } catch (deliveryError) {
            console.error('Failed to deliver pending invitations after email registration:', deliveryError)
        }

        return { success: true, message: '注册成功' }
    } catch (error) {
        console.error('Email registration error:', error)
        return { success: false, message: '注册失败，请稍后重试' }
    }
}

/**
 * 重置密码（通过手机号验证码）
 */
export async function resetPassword(
    phone: string,
    code: string,
    newPassword: string
): Promise<{ success: boolean; message: string }> {
    // 验证手机号格式
    if (!/^1[3-9]\d{9}$/.test(phone)) {
        return { success: false, message: '请输入正确的手机号' }
    }

    // 验证密码长度
    if (newPassword.length < 6) {
        return { success: false, message: '密码长度至少6位' }
    }

    // 查询验证码
    const verificationCode = await prisma.verificationCode.findUnique({
        where: { phone },
    })

    if (!verificationCode) {
        return { success: false, message: '验证码不存在，请重新获取' }
    }

    // 验证是否过期
    if (verificationCode.expires < new Date()) {
        return { success: false, message: '验证码已过期，请重新获取' }
    }

    // 验证码是否正确
    if (verificationCode.code !== code) {
        return { success: false, message: '验证码错误' }
    }

    // 查找用户
    const user = await prisma.user.findFirst({
        where: { phone },
    })

    if (!user) {
        return { success: false, message: '该手机号未注册' }
    }

    // 加密新密码
    const passwordHash = await bcrypt.hash(newPassword, 10)

    // 更新密码
    await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
    })

    // 删除验证码
    await prisma.verificationCode.delete({
        where: { phone },
    })

    return { success: true, message: '密码重置成功' }
}

/**
 * 修改密码（已登录用户）
 */
export async function changePassword(
    userId: string,
    oldPassword: string,
    newPassword: string
): Promise<{ success: boolean; message: string }> {
    // 验证密码长度
    if (newPassword.length < 6) {
        return { success: false, message: '新密码长度至少6位' }
    }

    // 查找用户
    const user = await prisma.user.findUnique({
        where: { id: userId },
    })

    if (!user) {
        return { success: false, message: '用户不存在' }
    }

    // 如果用户有旧密码，需要验证
    if (user.passwordHash) {
        const isValid = await bcrypt.compare(oldPassword, user.passwordHash)
        if (!isValid) {
            return { success: false, message: '原密码错误' }
        }
    }

    // 加密新密码
    const passwordHash = await bcrypt.hash(newPassword, 10)

    // 更新密码
    await prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
    })

    return { success: true, message: '密码修改成功' }
}

/**
 * 用户注册
 */
export async function register(
    phone: string,
    code: string,
    password: string,
    name: string
): Promise<{ success: boolean; message: string }> {
    // 验证手机号格式
    if (!/^1[3-9]\d{9}$/.test(phone)) {
        return { success: false, message: '请输入正确的手机号' }
    }

    // 验证密码长度
    if (password.length < 6) {
        return { success: false, message: '密码长度至少6位' }
    }

    // 验证姓名
    if (!name.trim()) {
        return { success: false, message: '请输入姓名' }
    }

    // 查询验证码
    const verificationCode = await prisma.verificationCode.findUnique({
        where: { phone },
    })

    if (!verificationCode) {
        return { success: false, message: '验证码不存在，请重新获取' }
    }

    // 验证是否过期
    if (verificationCode.expires < new Date()) {
        return { success: false, message: '验证码已过期，请重新获取' }
    }

    // 验证码是否正确
    if (verificationCode.code !== code) {
        return { success: false, message: '验证码错误' }
    }

    // 检查手机号是否已注册
    const existingUser = await prisma.user.findFirst({
        where: { phone },
    })

    if (existingUser) {
        return { success: false, message: '该手机号已注册，请直接登录' }
    }

    // 加密密码
    const passwordHash = await bcrypt.hash(password, 10)

    try {
        // 使用事务创建用户（不再自动创建工作空间，用户需要手动创建）
        const user = await prisma.$transaction(async (tx) => {
            // 创建用户
            return tx.user.create({
                data: {
                    phone,
                    name: name.trim(),
                    passwordHash,
                    email: `${phone}@placeholder.local`, // 临时邮箱，后续可修改
                },
            })
        })

        // 删除使用的验证码
        await prisma.verificationCode.delete({
            where: { phone },
        })

        try {
            await deliverPendingWorkspaceInvitationsToUser({
                userId: user.id,
                email: user.email,
                phone: user.phone,
            })
        } catch (deliveryError) {
            console.error('Failed to deliver pending invitations after phone registration:', deliveryError)
        }

        return { success: true, message: '注册成功' }
    } catch (error) {
        console.error('Registration error:', error)
        return { success: false, message: '注册失败，请稍后重试' }
    }
}
