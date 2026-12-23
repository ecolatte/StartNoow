'use server'

import { prisma } from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { checkWorkspacePermission } from '@/lib/permissions/permission'

// ============================================
// Types
// ============================================

export interface ClientListItem {
    id: string
    name: string
    region: string | null
    industry: string | null
    contactCount: number
    projectCount: number
}

export interface ClientContact {
    id: string
    name: string
    role: string | null
    phone: string | null
    email: string | null
    note: string | null
    isPrimary: boolean
}

export interface ClientProject {
    id: string
    name: string
    status: string
    startDate: Date | null
    endDate: Date | null
}

export interface ClientDetails {
    id: string
    name: string
    region: string | null
    industry: string | null
    // Company contact information
    address: string | null
    phone: string | null
    // Relations
    contacts: ClientContact[]
    projects: ClientProject[]
    createdAt: Date
    updatedAt: Date
}

export interface CreateClientInput {
    workspaceId: string
    name: string
    region?: string
    industry?: string
    address?: string
    phone?: string
    contacts?: Array<{
        name: string
        role?: string
        phone?: string
        email?: string
        note?: string
        isPrimary?: boolean
    }>
}

export interface UpdateClientInput {
    name?: string
    region?: string
    industry?: string
    address?: string
    phone?: string
}

export interface AddContactInput {
    name: string
    role?: string
    phone?: string
    email?: string
    note?: string
    isPrimary?: boolean
}

export interface ActionResult<T = void> {
    success: boolean
    message: string
    data?: T
}

// ============================================
// Query Actions
// ============================================

/**
 * 检查用户的客户权限
 * 返回用户对客户资源的权限状态
 */
export async function getClientPermissions(workspaceId: string): Promise<{
    canCreate: boolean
    canRead: boolean
    canUpdate: boolean
    canDelete: boolean
    canManage: boolean // MANAGE 权限用于查看统计数据
}> {
    const session = await auth()
    if (!session?.user?.id) {
        return {
            canCreate: false,
            canRead: false,
            canUpdate: false,
            canDelete: false,
            canManage: false,
        }
    }

    const [canCreate, canRead, canUpdate, canDelete, canManage] = await Promise.all([
        checkWorkspacePermission(session.user.id, workspaceId, 'CLIENT', 'CREATE'),
        checkWorkspacePermission(session.user.id, workspaceId, 'CLIENT', 'READ'),
        checkWorkspacePermission(session.user.id, workspaceId, 'CLIENT', 'UPDATE'),
        checkWorkspacePermission(session.user.id, workspaceId, 'CLIENT', 'DELETE'),
        checkWorkspacePermission(session.user.id, workspaceId, 'CLIENT', 'MANAGE'),
    ])

    return { canCreate, canRead, canUpdate, canDelete, canManage }
}

/**
 * Get clients list (lightweight for sidebar)
 */
export async function getClients(
    workspaceId: string,
    query?: string
): Promise<ClientListItem[]> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return []
        }

        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            workspaceId,
            'CLIENT',
            'READ'
        )
        if (!hasPermission) {
            return []
        }

        const clients = await prisma.client.findMany({
            where: {
                workspaceId,
                ...(query ? {
                    OR: [
                        { name: { contains: query, mode: 'insensitive' } },
                        { region: { contains: query, mode: 'insensitive' } },
                        { industry: { contains: query, mode: 'insensitive' } },
                    ],
                } : {}),
            },
            orderBy: { name: 'asc' },
            select: {
                id: true,
                name: true,
                region: true,
                industry: true,
                _count: {
                    select: {
                        contacts: true,
                        projects: true,
                    },
                },
            },
        })

        return clients.map(c => ({
            id: c.id,
            name: c.name,
            region: c.region,
            industry: c.industry,
            contactCount: c._count.contacts,
            projectCount: c._count.projects,
        }))
    } catch (error) {
        console.error('getClients error:', error)
        return []
    }
}

/**
 * Get full client details with projects
 */
export async function getClientDetails(
    clientId: string,
): Promise<ClientDetails | null> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return null
        }

        const clientAccess = await prisma.client.findUnique({
            where: { id: clientId },
            select: { workspaceId: true },
        })
        if (!clientAccess) {
            return null
        }

        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            clientAccess.workspaceId,
            'CLIENT',
            'READ'
        )
        if (!hasPermission) {
            return null
        }

        const client = await prisma.client.findUnique({
            where: { id: clientId },
            include: {
                contacts: {
                    orderBy: [
                        { isPrimary: 'desc' },
                        { name: 'asc' },
                    ],
                },
                projects: {
                    orderBy: { createdAt: 'desc' },
                },
            },
        })

        if (!client) return null

        type Contact = typeof client.contacts[number]

        return {
            id: client.id,
            name: client.name,
            region: client.region,
            industry: client.industry,
            address: client.address,
            phone: client.phone,
            contacts: client.contacts.map((c: Contact) => ({
                id: c.id,
                name: c.name,
                role: c.role,
                phone: c.phone,
                email: c.email,
                note: c.note,
                isPrimary: c.isPrimary,
            })),
            projects: client.projects.map(({ id, name, status, startDate, endDate }) => ({
                id, name, status, startDate, endDate,
            })),
            createdAt: client.createdAt,
            updatedAt: client.updatedAt,
        }
    } catch (error) {
        console.error('getClientDetails error:', error)
        return null
    }
}

/**
 * Get client by name (for AI tools)
 */
export async function getClientByName(
    workspaceId: string,
    name: string
): Promise<ClientDetails | null> {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return null
        }

        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            workspaceId,
            'CLIENT',
            'READ'
        )
        if (!hasPermission) {
            return null
        }

        const client = await prisma.client.findFirst({
            where: {
                workspaceId,
                name: { equals: name, mode: 'insensitive' },
            },
        })

        if (!client) return null
        return getClientDetails(client.id)
    } catch (error) {
        console.error('getClientByName error:', error)
        return null
    }
}

// ============================================
// Mutation Actions
// ============================================

/**
 * Create a new client with optional contacts
 */
export async function createClient(
    data: CreateClientInput
): Promise<ActionResult<{ id: string; name: string }>> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    // 检查权限：需要 CLIENT CREATE 权限
    const hasPermission = await checkWorkspacePermission(
        session.user.id,
        data.workspaceId,
        'CLIENT',
        'CREATE'
    )
    if (!hasPermission) {
        return { success: false, message: '没有权限创建客户' }
    }

    try {
        const client = await prisma.client.create({
            data: {
                workspaceId: data.workspaceId,
                name: data.name,
                region: data.region,
                industry: data.industry,
                address: data.address,
                phone: data.phone,
                createdById: session.user.id, // 记录创建者
                contacts: data.contacts ? {
                    create: data.contacts.map(c => ({
                        name: c.name,
                        role: c.role,
                        phone: c.phone,
                        email: c.email,
                        note: c.note,
                        isPrimary: c.isPrimary ?? false,
                    })),
                } : undefined,
            },
        })

        revalidatePath('/clients')

        return {
            success: true,
            message: `客户 "${client.name}" 创建成功`,
            data: { id: client.id, name: client.name },
        }
    } catch (error) {
        console.error('createClient error:', error)
        // Check for unique constraint violation
        if (error instanceof Error && error.message.includes('Unique constraint')) {
            return {
                success: false,
                message: `客户 "${data.name}" 已存在`,
            }
        }
        return {
            success: false,
            message: error instanceof Error ? error.message : '创建客户失败',
        }
    }
}

/**
 * Update client basic or billing info
 */
export async function updateClient(
    clientId: string,
    data: UpdateClientInput
): Promise<ActionResult<{ id: string; name: string }>> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    try {
        // 获取客户信息以检查权限
        const existingClient = await prisma.client.findUnique({
            where: { id: clientId },
            select: { workspaceId: true, createdById: true },
        })
        if (!existingClient) {
            return { success: false, message: '客户不存在' }
        }

        // 检查权限：需要 CLIENT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingClient.workspaceId,
            'CLIENT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改客户' }
        }

        // MANAGE 代表“可管理全部客户”；当前仅 Workspace Owner 拥有
        const hasManagePermission = await checkWorkspacePermission(
            session.user.id,
            existingClient.workspaceId,
            'CLIENT',
            'MANAGE'
        )
        // 如果没有 MANAGE 权限，只能编辑自己创建的客户
        if (!hasManagePermission && existingClient.createdById !== session.user.id) {
            return { success: false, message: '只能编辑自己创建的客户' }
        }

        const client = await prisma.client.update({
            where: { id: clientId },
            data: {
                name: data.name,
                region: data.region,
                industry: data.industry,
                address: data.address,
                phone: data.phone,
            },
        })

        revalidatePath('/clients')
        revalidatePath(`/clients?id=${clientId}`)

        return {
            success: true,
            message: '客户信息更新成功',
            data: { id: client.id, name: client.name },
        }
    } catch (error) {
        console.error('updateClient error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新客户失败',
        }
    }
}

/**
 * Delete a client
 */
export async function deleteClient(
    clientId: string
): Promise<ActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    try {
        // 获取客户信息以检查权限
        const existingClient = await prisma.client.findUnique({
            where: { id: clientId },
            select: { workspaceId: true },
        })
        if (!existingClient) {
            return { success: false, message: '客户不存在' }
        }

        // 检查权限：需要 CLIENT DELETE 权限（只有 Owner 有此权限）
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingClient.workspaceId,
            'CLIENT',
            'DELETE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限删除客户' }
        }

        await prisma.client.delete({ where: { id: clientId } })

        revalidatePath('/clients')

        return {
            success: true,
            message: '客户已删除',
        }
    } catch (error) {
        console.error('deleteClient error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '删除客户失败',
        }
    }
}

// ============================================
// Contact Actions
// ============================================

/**
 * Add a contact to a client
 */
export async function addContact(
    clientId: string,
    data: AddContactInput
): Promise<ActionResult<{ id: string; name: string }>> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    try {
        // 获取客户信息以检查权限
        const existingClient = await prisma.client.findUnique({
            where: { id: clientId },
            select: { workspaceId: true, createdById: true },
        })
        if (!existingClient) {
            return { success: false, message: '客户不存在' }
        }

        // 检查权限：需要 CLIENT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            existingClient.workspaceId,
            'CLIENT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限添加联系人' }
        }

        // MANAGE 代表“可管理全部客户”；当前仅 Workspace Owner 拥有
        const hasManagePermission = await checkWorkspacePermission(
            session.user.id,
            existingClient.workspaceId,
            'CLIENT',
            'MANAGE'
        )
        if (!hasManagePermission && existingClient.createdById !== session.user.id) {
            return { success: false, message: '只能为自己创建的客户添加联系人' }
        }

        // If this is set as primary, unset other primary contacts
        if (data.isPrimary) {
            await prisma.clientContact.updateMany({
                where: { clientId, isPrimary: true },
                data: { isPrimary: false },
            })
        }

        const contact = await prisma.clientContact.create({
            data: {
                clientId,
                name: data.name,
                role: data.role,
                phone: data.phone,
                email: data.email,
                note: data.note,
                isPrimary: data.isPrimary ?? false,
            },
        })

        revalidatePath('/clients')
        revalidatePath(`/clients?id=${clientId}`)

        return {
            success: true,
            message: `联系人 "${contact.name}" 添加成功`,
            data: { id: contact.id, name: contact.name },
        }
    } catch (error) {
        console.error('addContact error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '添加联系人失败',
        }
    }
}

/**
 * Update a contact
 */
export async function updateContact(
    contactId: string,
    data: Partial<AddContactInput>
): Promise<ActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    try {
        const contact = await prisma.clientContact.findUnique({
            where: { id: contactId },
            include: {
                client: {
                    select: { workspaceId: true, createdById: true },
                },
            },
        })

        if (!contact) {
            return { success: false, message: '联系人不存在' }
        }

        // 检查权限：需要 CLIENT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            contact.client.workspaceId,
            'CLIENT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限修改联系人' }
        }

        // MANAGE 代表“可管理全部客户”；当前仅 Workspace Owner 拥有
        const hasManagePermission = await checkWorkspacePermission(
            session.user.id,
            contact.client.workspaceId,
            'CLIENT',
            'MANAGE'
        )
        if (!hasManagePermission && contact.client.createdById !== session.user.id) {
            return { success: false, message: '只能修改自己创建的客户的联系人' }
        }

        // If setting as primary, unset other primary contacts
        if (data.isPrimary) {
            await prisma.clientContact.updateMany({
                where: { clientId: contact.clientId, isPrimary: true },
                data: { isPrimary: false },
            })
        }

        await prisma.clientContact.update({
            where: { id: contactId },
            data: {
                name: data.name,
                role: data.role,
                phone: data.phone,
                email: data.email,
                note: data.note,
                isPrimary: data.isPrimary,
            },
        })

        revalidatePath('/clients')
        revalidatePath(`/clients?id=${contact.clientId}`)

        return {
            success: true,
            message: '联系人信息更新成功',
        }
    } catch (error) {
        console.error('updateContact error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '更新联系人失败',
        }
    }
}

/**
 * Delete a contact
 */
export async function deleteContact(
    contactId: string
): Promise<ActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    try {
        const contact = await prisma.clientContact.findUnique({
            where: { id: contactId },
            include: {
                client: {
                    select: { workspaceId: true, createdById: true },
                },
            },
        })

        if (!contact) {
            return { success: false, message: '联系人不存在' }
        }

        // 检查权限：需要 CLIENT DELETE 权限（只有 Owner 有此权限）
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            contact.client.workspaceId,
            'CLIENT',
            'DELETE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限删除联系人' }
        }

        await prisma.clientContact.delete({ where: { id: contactId } })

        revalidatePath('/clients')
        revalidatePath(`/clients?id=${contact.clientId}`)

        return {
            success: true,
            message: '联系人已删除',
        }
    } catch (error) {
        console.error('deleteContact error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '删除联系人失败',
        }
    }
}

// ============================================
// Project Association
// ============================================

/**
 * Link a project to a client
 */
export async function linkProjectToClient(
    projectId: string,
    clientId: string
): Promise<ActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    try {
        // 获取项目信息以检查权限
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { workspaceId: true },
        })
        if (!project) {
            return { success: false, message: '项目不存在' }
        }

        // 检查权限：需要 PROJECT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            project.workspaceId,
            'PROJECT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限关联项目' }
        }

        await prisma.project.update({
            where: { id: projectId },
            data: { clientId },
        })

        revalidatePath('/clients')
        revalidatePath('/projects')

        return {
            success: true,
            message: '项目已关联到客户',
        }
    } catch (error) {
        console.error('linkProjectToClient error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '关联项目失败',
        }
    }
}

/**
 * Unlink a project from client
 */
export async function unlinkProjectFromClient(
    projectId: string
): Promise<ActionResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    try {
        // 获取项目信息以检查权限
        const project = await prisma.project.findUnique({
            where: { id: projectId },
            select: { workspaceId: true },
        })
        if (!project) {
            return { success: false, message: '项目不存在' }
        }

        // 检查权限：需要 PROJECT UPDATE 权限
        const hasPermission = await checkWorkspacePermission(
            session.user.id,
            project.workspaceId,
            'PROJECT',
            'UPDATE'
        )
        if (!hasPermission) {
            return { success: false, message: '没有权限取消关联' }
        }

        await prisma.project.update({
            where: { id: projectId },
            data: { clientId: null },
        })

        revalidatePath('/clients')
        revalidatePath('/projects')

        return {
            success: true,
            message: '项目已取消关联',
        }
    } catch (error) {
        console.error('unlinkProjectFromClient error:', error)
        return {
            success: false,
            message: error instanceof Error ? error.message : '取消关联失败',
        }
    }
}
