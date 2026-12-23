import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// 轮询间隔（毫秒）
const POLL_INTERVAL = 5000

export async function GET() {
    const session = await auth()
    if (!session?.user?.id) {
        return new Response('Unauthorized', { status: 401 })
    }

    const userId = session.user.id
    let lastCount = -1

    const stream = new ReadableStream({
        async start(controller) {
            const encoder = new TextEncoder()

            const sendCount = async () => {
                try {
                    const count = await prisma.notification.count({
                        where: {
                            userId,
                            isRead: false,
                        },
                    })

                    // 只有当数量变化时才发送
                    if (count !== lastCount) {
                        lastCount = count
                        const data = `data: ${JSON.stringify({ count })}\n\n`
                        controller.enqueue(encoder.encode(data))
                    }
                } catch (error) {
                    console.error('SSE notification count error:', error)
                }
            }

            // 立即发送一次
            await sendCount()

            // 定时轮询数据库
            const interval = setInterval(sendCount, POLL_INTERVAL)

            // 当连接关闭时清理
            const cleanup = () => {
                clearInterval(interval)
            }

            // 监听连接关闭
            controller.close = cleanup
        },
    })

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    })
}
