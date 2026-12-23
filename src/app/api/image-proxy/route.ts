import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'

const MAX_IMAGE_BYTES = 20 * 1024 * 1024

function getAllowedImageOrigins() {
    const bucket = process.env.TENCENT_COS_BUCKET || ''
    const region = process.env.TENCENT_COS_REGION || 'ap-shanghai'
    const origins = new Set<string>()

    if (bucket) {
        origins.add(`https://${bucket}.cos.${region}.myqcloud.com`)
    }

    const baseUrl = process.env.TENCENT_COS_BASE_URL?.replace(/\/+$/, '')
    if (baseUrl) {
        try {
            origins.add(new URL(baseUrl).origin)
        } catch {
            // Ignore invalid deployment config here; the explicit bucket origin above still applies.
        }
    }

    return origins
}

function isAllowedImageUrl(url: URL) {
    if (url.protocol !== 'https:') {
        return false
    }

    return getAllowedImageOrigins().has(url.origin)
}

export async function GET(request: NextRequest) {
    const session = await auth()
    if (!session?.user?.id) {
        return NextResponse.json({ message: '未授权' }, { status: 401 })
    }

    const rawUrl = request.nextUrl.searchParams.get('url')
    if (!rawUrl) {
        return NextResponse.json({ message: '缺少图片地址' }, { status: 400 })
    }

    let imageUrl: URL
    try {
        imageUrl = new URL(rawUrl)
    } catch {
        return NextResponse.json({ message: '图片地址无效' }, { status: 400 })
    }

    if (!isAllowedImageUrl(imageUrl)) {
        return NextResponse.json({ message: '不支持的图片来源' }, { status: 400 })
    }

    const response = await fetch(imageUrl.toString(), { cache: 'no-store' })
    if (!response.ok) {
        return NextResponse.json({ message: '图片读取失败' }, { status: response.status })
    }

    const contentType = response.headers.get('content-type') || ''
    if (!contentType.startsWith('image/')) {
        return NextResponse.json({ message: '目标不是图片' }, { status: 400 })
    }

    const contentLength = Number(response.headers.get('content-length') || 0)
    if (contentLength > MAX_IMAGE_BYTES) {
        return NextResponse.json({ message: '图片过大' }, { status: 413 })
    }

    const imageBytes = await response.arrayBuffer()
    if (imageBytes.byteLength > MAX_IMAGE_BYTES) {
        return NextResponse.json({ message: '图片过大' }, { status: 413 })
    }

    return new NextResponse(imageBytes, {
        headers: {
            'Content-Type': contentType,
            'Cache-Control': 'private, max-age=300',
        },
    })
}
