import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
    const adminEmail = process.env.INIT_ADMIN_EMAIL?.trim()
    const adminPassword = process.env.INIT_ADMIN_PASSWORD
    const adminPhone = process.env.INIT_ADMIN_PHONE || undefined
    if (!adminEmail || !adminPassword || adminPassword.length < 16 || Buffer.byteLength(adminPassword) > 72) {
        throw new Error('Set INIT_ADMIN_EMAIL and INIT_ADMIN_PASSWORD (16+ characters, at most 72 bytes)')
    }
    const adminName = process.env.INIT_ADMIN_NAME || 'Admin'
    const forceResetPassword = process.env.INIT_FORCE_RESET_ADMIN_PASSWORD === 'true'
    const passwordHash = await bcrypt.hash(adminPassword, 10)

    // 创建或更新超级管理员（users 表，用于主站登录）
    const userAdmin = await prisma.user.upsert({
        where: { email: adminEmail },
        update: {
            systemRole: 'SUPER_ADMIN',
            name: adminName,
        },
        create: {
            email: adminEmail,
            phone: adminPhone,
            name: adminName,
            passwordHash,
            systemRole: 'SUPER_ADMIN',
        },
    })

    if (!userAdmin.passwordHash || forceResetPassword) {
        await prisma.user.update({
            where: { id: userAdmin.id },
            data: { passwordHash },
        })
    }
    console.log(`✅ User admin ready: ${userAdmin.email}`)

    // 创建或更新管理后台账号（admin_users 表，用于 /admin-login）
    const adminPanelUser = await prisma.adminUser.upsert({
        where: { email: adminEmail },
        update: {
            name: adminName,
            status: 'ACTIVE',
            ...(forceResetPassword ? { passwordHash } : {}),
        },
        create: {
            email: adminEmail,
            passwordHash,
            name: adminName,
            status: 'ACTIVE',
        },
    })
    console.log(`✅ Admin panel user ready: ${adminPanelUser.email}`)

    // 初始化系统配置（如果不存在）
    const defaultConfigs = [
        { key: 'general.site_name', value: 'StartNoow', description: '网站名称', category: 'general', isPublic: true },
        { key: 'general.support_email', value: process.env.SUPPORT_EMAIL || '', description: '客服邮箱', category: 'general', isPublic: true },
        { key: 'ai.default_model', value: 'gpt-4o-mini', description: '默认 AI 模型', category: 'ai', isPublic: true },
        { key: 'registration.open', value: 'true', description: '是否开放注册', category: 'registration', isPublic: true },
        { key: 'feature.maintenance_mode', value: 'false', description: '维护模式', category: 'feature', isPublic: true },
        { key: 'notification.email_enabled', value: 'true', description: '邮件通知开关', category: 'notification', isPublic: false },
        { key: 'notification.sms_enabled', value: 'true', description: '短信通知开关', category: 'notification', isPublic: false },
    ]

    for (const config of defaultConfigs) {
        await prisma.systemConfig.upsert({
            where: { key: config.key },
            update: {},
            create: config,
        })
    }
    console.log(`✅ System configs initialized (${defaultConfigs.length} items)`)

    // 初始化套餐配置
    const planConfigs = [
        { key: 'plan.free.price', value: '0', description: '免费版价格', category: 'plan', isPublic: true },
        { key: 'plan.free.workspace_limit', value: '1', description: '免费版工作区数量', category: 'plan', isPublic: true },
        { key: 'plan.free.member_limit', value: '1', description: '免费版成员数量', category: 'plan', isPublic: true },
        { key: 'plan.free.token_limit', value: '10000', description: '免费版 Token 限额', category: 'plan', isPublic: true },
        { key: 'plan.pro.price', value: '199', description: '专业版价格', category: 'plan', isPublic: true },
        { key: 'plan.pro.workspace_limit', value: '3', description: '专业版工作区数量', category: 'plan', isPublic: true },
        { key: 'plan.pro.member_limit', value: '1', description: '专业版成员数量', category: 'plan', isPublic: true },
        { key: 'plan.pro.token_limit', value: '1000000', description: '专业版 Token 限额', category: 'plan', isPublic: true },
        { key: 'plan.team.price', value: '399', description: '团队版价格', category: 'plan', isPublic: true },
        { key: 'plan.team.workspace_limit', value: '15', description: '团队版工作区数量', category: 'plan', isPublic: true },
        { key: 'plan.team.member_limit', value: '5', description: '团队版成员数量', category: 'plan', isPublic: true },
        { key: 'plan.team.token_limit', value: '5000000', description: '团队版 Token 限额', category: 'plan', isPublic: true },
        { key: 'plan.custom.price', value: '-1', description: '定制版价格', category: 'plan', isPublic: true },
        { key: 'plan.custom.workspace_limit', value: '-1', description: '定制版工作区数量', category: 'plan', isPublic: true },
        { key: 'plan.custom.member_limit', value: '-1', description: '定制版成员数量', category: 'plan', isPublic: true },
        { key: 'plan.custom.token_limit', value: '-1', description: '定制版 Token 限额', category: 'plan', isPublic: true },
    ]

    for (const config of planConfigs) {
        await prisma.systemConfig.upsert({
            where: { key: config.key },
            update: {},
            create: config,
        })
    }
    console.log(`✅ Plan configs initialized (${planConfigs.length} items)`)

    console.log('')
    console.log('🎉 Production seeding completed!')
    console.log('')
}

main()
    .catch((e) => {
        console.error('❌ Seeding failed:', e)
        process.exit(1)
    })
    .finally(async () => {
        await prisma.$disconnect()
    })
