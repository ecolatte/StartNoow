import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { randomUUID } from 'crypto'
import { uploadToObjectStorage } from '@/lib/storage/object-storage'

export async function POST(request: NextRequest) {
    try {
        const session = await auth()
        if (!session?.user?.id) {
            return NextResponse.json({ message: '未授权' }, { status: 401 })
        }

        const formData = await request.formData()
        const file = formData.get('file') as File | null
        const workspaceId = formData.get('workspaceId') as string | null

        if (!file) {
            return NextResponse.json({ message: '请选择文件' }, { status: 400 })
        }

        if (!workspaceId) {
            return NextResponse.json({ message: '缺少团队 ID' }, { status: 400 })
        }

        // 验证用户是否是工作空间的 Owner 或 Admin
        const membership = await prisma.workspaceMember.findUnique({
            where: {
                userId_workspaceId: {
                    userId: session.user.id,
                    workspaceId,
                }
            }
        })

        if (!membership || (membership.role !== 'OWNER' && membership.role !== 'ADMIN')) {
            return NextResponse.json({ message: '无权限修改团队Logo' }, { status: 403 })
        }

        // 验证文件类型
        const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
        if (!validTypes.includes(file.type)) {
            return NextResponse.json({ message: '不支持的图片格式' }, { status: 400 })
        }

        // 验证文件大小 (2MB)
        if (file.size > 2 * 1024 * 1024) {
            return NextResponse.json({ message: '图片大小不能超过 2MB' }, { status: 400 })
        }

        // 生成文件名
        const ext = file.name.split('.').pop() || 'png'
        const filename = `team-logo-${workspaceId}-${randomUUID()}.${ext}`

        const bytes = await file.arrayBuffer()
        const buffer = Buffer.from(bytes)
        const url = await uploadToObjectStorage({
            buffer,
            mimeType: file.type,
            filename,
            directory: 'team-logos',
        })

        // 更新工作空间的 logo
        await prisma.workspace.update({
            where: { id: workspaceId },
            // @ts-ignore: Schema updated but client not regenerated in this environment
            data: { logo: url }
        })

        return NextResponse.json({
            success: true,
            url
        })
    } catch (error) {
        console.error('Upload team logo error:', error)
        return NextResponse.json({ message: `上传失败: ${(error as Error).message}` }, { status: 500 })
    }
}
