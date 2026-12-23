import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { deliverPendingWorkspaceInvitationsToUser } from '@/lib/workspace-invitations'

export const { handlers, auth, signIn, signOut } = NextAuth({
    trustHost: true,
    providers: [
        // 密码登录
        Credentials({
            id: 'credentials',
            name: 'Credentials',
            credentials: {
                email: { label: '邮箱', type: 'email' },
                password: { label: '密码', type: 'password' },
            },
            async authorize(credentials) {
                const email = credentials?.email as string
                const password = credentials?.password as string

                if (!email || !password) {
                    throw new Error('请输入邮箱和密码')
                }

                // 查找用户
                const user = await prisma.user.findUnique({
                    where: { email },
                })

                if (!user) {
                    throw new Error('用户不存在')
                }

                if (!user.passwordHash) {
                    throw new Error('该账户未设置密码，请使用手机号找回密码')
                }

                // 验证密码
                const isValid = await bcrypt.compare(password, user.passwordHash)
                if (!isValid) {
                    throw new Error('密码错误')
                }

                return {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    phone: user.phone ?? undefined,
                    plan: user.plan,
                    onboardingCompleted: user.onboardingCompleted,
                    systemRole: user.systemRole ?? undefined,
                    image: user.avatarUrl,
                }
            },
        }),
        // 手机号验证码登录
        Credentials({
            id: 'phone',
            name: 'Phone',
            credentials: {
                phone: { label: '手机号', type: 'text' },
                code: { label: '验证码', type: 'text' },
            },
            async authorize(credentials) {
                const phone = credentials?.phone as string
                const code = credentials?.code as string

                if (!phone || !code) {
                    throw new Error('请输入手机号和验证码')
                }

                // 查询验证码
                const verificationCode = await prisma.verificationCode.findUnique({
                    where: { phone },
                })

                if (!verificationCode) {
                    throw new Error('验证码不存在，请重新获取')
                }

                // 验证是否过期
                if (verificationCode.expires < new Date()) {
                    throw new Error('验证码已过期，请重新获取')
                }

                // 验证码是否正确
                if (verificationCode.code !== code) {
                    throw new Error('验证码错误')
                }

                // 验证成功，删除验证码（防重放）
                await prisma.verificationCode.delete({
                    where: { phone },
                })

                // 查找用户
                let user = await prisma.user.findFirst({
                    where: { phone },
                })

                // 如果用户不存在，自动注册
                if (!user) {
                    // 生成唯一的 workspace slug
                    const slug = `my-team-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

                    // 使用事务创建用户、工作空间和成员关系
                    const result = await prisma.$transaction(async (tx) => {
                        // 1. 创建用户（无需密码，使用验证码登录）
                        const newUser = await tx.user.create({
                            data: {
                                phone,
                                name: `用户${phone.slice(-4)}`, // 默认名称：用户+手机尾号
                                email: `${phone}@placeholder.local`, // 临时邮箱
                            },
                        })

                        // 2. 创建默认个人项目
                        await tx.project.create({
                            data: {
                                name: '我的项目',
                                description: '这是您的默认个人项目，可以在这里管理个人任务',
                                ownerId: newUser.id,
                                workspaceId: null as unknown as string,
                                status: 'STARTED',
                            },
                        })

                        // 3. 创建默认工作空间
                        const workspace = await tx.workspace.create({
                            data: {
                                name: '我的团队',
                                slug,
                                ownerId: newUser.id,
                            },
                        })

                        // 4. 创建成员关系
                        await tx.workspaceMember.create({
                            data: {
                                userId: newUser.id,
                                workspaceId: workspace.id,
                                role: 'OWNER',
                            },
                        })

                        return newUser
                    })

                    user = result

                    try {
                        await deliverPendingWorkspaceInvitationsToUser({
                            userId: user.id,
                            email: user.email,
                            phone: user.phone,
                        })
                    } catch (deliveryError) {
                        console.error('Failed to deliver pending invitations after phone auto-registration:', deliveryError)
                    }
                }

                return {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    phone: user.phone ?? undefined,
                    plan: user.plan,
                    onboardingCompleted: user.onboardingCompleted,
                    systemRole: user.systemRole ?? undefined,
                    image: user.avatarUrl,
                }
            },
        }),
    ],
    pages: {
        signIn: '/login',
    },
    callbacks: {
        async jwt({ token, user, trigger, session }) {
            if (user) {
                token.id = user.id
                token.phone = (user as { phone?: string }).phone
                token.plan = (user as { plan?: string }).plan
                token.onboardingCompleted = (user as { onboardingCompleted?: boolean }).onboardingCompleted
                token.systemRole = (user as { systemRole?: string }).systemRole
                token.picture = user.image
            }
            // 处理 session 更新（如修改用户名）
            if (trigger === 'update' && session?.name) {
                token.name = session.name
            }
            // 处理头像更新
            if (trigger === 'update' && session?.image) {
                token.picture = session.image
            }
            // 处理 plan 更新
            if (trigger === 'update' && session?.plan) {
                token.plan = session.plan
            }
            // 处理 onboardingCompleted 更新
            if (trigger === 'update' && session?.onboardingCompleted !== undefined) {
                token.onboardingCompleted = session.onboardingCompleted
            }
            return token
        },
        async session({ session, token }) {
            if (session.user) {
                session.user.id = token.id as string
                session.user.name = token.name; // 确保从 token 同步最新的 name
                (session.user as { phone?: string }).phone = token.phone as string;
                (session.user as { plan?: string }).plan = token.plan as string;
                (session.user as { onboardingCompleted?: boolean }).onboardingCompleted = token.onboardingCompleted as boolean
                    ; (session.user as { systemRole?: string }).systemRole = token.systemRole as string | undefined
                session.user.image = token.picture
            }
            return session
        },
    },
    session: {
        strategy: 'jwt',
    },
})
