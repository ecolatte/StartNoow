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

        if (!file) {
            return NextResponse.json({ message: '请选择文件' }, { status: 400 })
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
        const filename = `user-avatar-${session.user.id}-${randomUUID()}.${ext}`

        const bytes = await file.arrayBuffer()
        const buffer = Buffer.from(bytes)
        const url = await uploadToObjectStorage({
            buffer,
            mimeType: file.type,
            filename,
            directory: 'avatars',
        })

        // 更新用户 avatar
        await prisma.user.update({
            where: { id: session.user.id },
            data: { avatarUrl: url }
        })

        return NextResponse.json({
            success: true,
            url
        })
    } catch (error) {
        console.error('Upload user avatar error:', error)
        return NextResponse.json({ message: '上传失败' }, { status: 500 })
    }
}
