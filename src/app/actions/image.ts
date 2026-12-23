'use server'

/**
 * AI Image Generation Server Action
 * 双栈策略：
 * - Global: Google Imagen 3
 * - CN: Aliyun Tongyi Wanx (通义万相)
 */

import { auth } from '@/auth'
import { uploadToObjectStorage } from '@/lib/storage/object-storage'

// ============================================
// Types
// ============================================

export interface GenerateImageParams {
    prompt: string
    aspectRatio: '1:1' | '16:9' | '9:16' | '4:3'
    style: 'photorealistic' | 'flat_illustration' | '3d_render' | 'watercolor'
    purpose?: string
}

export interface GenerateImageResult {
    success: boolean
    imageUrl?: string
    error?: string
    provider?: 'google' | 'aliyun'
    prompt?: string
}

// ============================================
// Helper Functions
// ============================================

/**
 * 获取当前区域配置
 */
function getRegion(): 'CN' | 'GLOBAL' {
    return (process.env.NEXT_PUBLIC_REGION as 'CN' | 'GLOBAL') || 'GLOBAL'
}

/**
 * 将宽高比转换为尺寸
 */
function aspectRatioToSize(aspectRatio: string): { width: number; height: number } {
    const sizeMap: Record<string, { width: number; height: number }> = {
        '1:1': { width: 1024, height: 1024 },
        '16:9': { width: 1280, height: 720 },
        '9:16': { width: 720, height: 1280 },
        '4:3': { width: 1024, height: 1024 }, // Wanx v1 不支持 4:3，回退到 1:1
    }
    return sizeMap[aspectRatio] || sizeMap['1:1']
}

/**
 * 将样式映射到模型参数
 */
function styleToModelParams(style: string, provider: 'google' | 'aliyun') {
    if (provider === 'google') {
        // Google Imagen 不需要额外的样式参数，在 prompt 中处理
        return {}
    }

    // Aliyun Wanx 样式映射
    const wanxStyleMap: Record<string, string> = {
        'photorealistic': '<photography>',
        'flat_illustration': '<flat illustration>',
        '3d_render': '<3d cartoon>',
        'watercolor': '<watercolor>',
    }
    return { style: wanxStyleMap[style] || '' }
}

// ============================================
// Google Imagen 3 Implementation
// ============================================

async function generateWithGoogleImagen(params: GenerateImageParams): Promise<GenerateImageResult> {
    // 支持多种环境变量名称
    const apiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY

    if (!apiKey) {
        return { success: false, error: 'Google/Gemini API Key not configured. Set GOOGLE_API_KEY or GEMINI_API_KEY in .env' }
    }

    const { width, height } = aspectRatioToSize(params.aspectRatio)

    // 增强 prompt 以包含样式信息
    const stylePrompts: Record<string, string> = {
        'photorealistic': 'photorealistic, highly detailed, 8K, professional photography',
        'flat_illustration': 'flat vector illustration, clean lines, modern design, minimalist',
        '3d_render': '3D rendered, CGI, detailed textures, professional 3D graphics',
        'watercolor': 'watercolor painting style, artistic, soft brush strokes, traditional art',
    }

    const enhancedPrompt = `${params.prompt}, ${stylePrompts[params.style] || ''}`

    try {
        // 使用 Gemini API 的 imagen 模型
        // 参考: https://ai.google.dev/gemini-api/docs/imagen
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${apiKey}`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    instances: [
                        { prompt: enhancedPrompt },
                    ],
                    parameters: {
                        sampleCount: 1,
                        aspectRatio: params.aspectRatio,
                        safetyFilterLevel: 'BLOCK_ONLY_HIGH',
                        personGeneration: 'ALLOW_ADULT',
                    },
                }),
            }
        )

        const responseText = await response.text()
        console.log('[Imagen] Response status:', response.status)
        console.log('[Imagen] Response:', responseText.substring(0, 500))

        if (!response.ok) {
            console.error('[Imagen] API Error:', responseText)

            // 如果 Imagen 不可用，尝试使用 Gemini 生成描述性回复
            return {
                success: false,
                error: `Imagen API 暂不可用 (${response.status})。请确保您的 API Key 已启用 Imagen 模型。`,
            }
        }

        const result = JSON.parse(responseText)

        // 提取 base64 图片数据
        const prediction = result.predictions?.[0]
        if (!prediction?.bytesBase64Encoded) {
            console.error('[Imagen] No image in response:', result)
            return { success: false, error: 'No image generated. Response: ' + JSON.stringify(result).substring(0, 200) }
        }

        // 上传到对象存储（失败时回退 data URL，避免功能中断）
        const imageUrl = await uploadBase64ImageToStorage(
            prediction.bytesBase64Encoded,
            'image/png',
            `generated-${Date.now()}.png`
        )

        return {
            success: true,
            imageUrl,
            provider: 'google',
            prompt: enhancedPrompt,
        }
    } catch (error) {
        console.error('[Imagen] Error:', error)
        return { success: false, error: `Imagen error: ${error instanceof Error ? error.message : String(error)}` }
    }
}

// ============================================
// Aliyun Tongyi Wanx Implementation
// ============================================

async function generateWithAliyunWanx(params: GenerateImageParams): Promise<GenerateImageResult> {
    // 验证 DashScope API Key (支持多种变量名)
    const apiKey = process.env.DASHSCOPE_API_KEY || process.env.DashScope_API_KEY || process.env.QWEN_API_KEY
    if (!apiKey) {
        return { success: false, error: 'DashScope API Key not configured' }
    }

    const { width, height } = aspectRatioToSize(params.aspectRatio)
    const styleParams = styleToModelParams(params.style, 'aliyun')

    // 中文区域可以使用中文 prompt，添加样式标签
    // 通义万相 wanx-v1
    const enhancedPrompt = `${styleParams.style || ''} ${params.prompt}`.trim()

    try {
        // 通义万相 API - 使用 DashScope
        const response = await fetch(
            'https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`,
                    'X-DashScope-Async': 'enable', // 异步模式
                },
                body: JSON.stringify({
                    model: 'wanx-v1',
                    input: {
                        prompt: enhancedPrompt,
                    },
                    parameters: {
                        size: `${width}*${height}`,
                        n: 1,
                        style: styleParams.style ? undefined : '<auto>',
                    },
                }),
            }
        )

        if (!response.ok) {
            const errorText = await response.text()
            console.error('[Wanx] API Error:', errorText)
            return { success: false, error: `Wanx API error: ${response.status}` }
        }

        const result = await response.json()

        // 异步任务，需要轮询获取结果
        const taskId = result.output?.task_id
        if (!taskId) {
            return { success: false, error: 'No task ID returned' }
        }

        // 轮询获取结果
        const imageResult = await pollWanxTask(taskId, apiKey)
        if (!imageResult.success) {
            return imageResult
        }

        return {
            success: true,
            imageUrl: imageResult.imageUrl,
            provider: 'aliyun',
            prompt: enhancedPrompt,
        }
    } catch (error) {
        console.error('[Wanx] Error:', error)
        return { success: false, error: `Wanx error: ${error}` }
    }
}

/**
 * 轮询通义万相任务状态
 */
async function pollWanxTask(taskId: string, apiKey: string, maxAttempts = 60): Promise<GenerateImageResult> {
    for (let i = 0; i < maxAttempts; i++) {
        await new Promise(resolve => setTimeout(resolve, 2000)) // 等待 2 秒

        try {
            const response = await fetch(
                `https://dashscope.aliyuncs.com/api/v1/tasks/${taskId}`,
                {
                    headers: {
                        'Authorization': `Bearer ${apiKey}`,
                    },
                }
            )

            if (!response.ok) {
                continue
            }

            const result = await response.json()
            const status = result.output?.task_status

            if (status === 'SUCCEEDED') {
                const imageUrl = result.output?.results?.[0]?.url
                if (imageUrl) {
                    // 下载并上传到我们的对象存储
                    const permanentUrl = await downloadAndUploadToStorage(imageUrl)
                    return { success: true, imageUrl: permanentUrl }
                }
                return { success: false, error: 'No image URL in result' }
            } else if (status === 'FAILED') {
                return { success: false, error: result.output?.message || 'Task failed' }
            }
            // PENDING 或 RUNNING 状态继续轮询
        } catch (error) {
            console.error('[Wanx Poll] Error:', error)
        }
    }

    return { success: false, error: 'Task timeout' }
}

// ============================================
// Object Storage Upload Functions
// ============================================

/**
 * 上传 Base64 图片到对象存储
 */
async function uploadBase64ImageToStorage(base64Data: string, mimeType: string, filename: string): Promise<string> {
    try {
        const buffer = Buffer.from(base64Data, 'base64')
        return await uploadToObjectStorage({
            buffer,
            mimeType,
            filename,
            directory: 'ai-images',
        })
    } catch (error) {
        console.error('[Object Storage Upload] Error:', error)
        // 失败时返回 data URL
        return `data:${mimeType};base64,${base64Data}`
    }
}

/**
 * 下载远程图片并上传到对象存储
 */
async function downloadAndUploadToStorage(imageUrl: string): Promise<string> {
    try {
        // 下载图片
        const response = await fetch(imageUrl)
        if (!response.ok) {
            return imageUrl
        }

        const arrayBuffer = await response.arrayBuffer()
        const buffer = Buffer.from(arrayBuffer)
        const base64 = buffer.toString('base64')

        // 获取文件扩展名
        const ext = imageUrl.split('.').pop()?.split('?')[0] || 'png'
        const filename = `generated-${Date.now()}.${ext}`

        return await uploadBase64ImageToStorage(base64, `image/${ext}`, filename)
    } catch (error) {
        console.error('[Download & Upload] Error:', error)
        return imageUrl
    }
}

// ============================================
// Main Server Action
// ============================================

/**
 * 生成 AI 图片 - 主入口
 */
export async function generateImageAction(params: GenerateImageParams): Promise<GenerateImageResult> {
    // 验证用户身份
    const session = await auth()
    if (!session?.user) {
        return { success: false, error: '请先登录' }
    }

    console.log('[generateImageAction] Params:', params)

    // 默认使用 Aliyun Wanx (通义万相 / Qwen Image)
    console.log('[generateImageAction] Using Default Provider: Aliyun Wanx')

    try {
        return await generateWithAliyunWanx(params)
    } catch (error) {
        console.error('[generateImageAction] Error:', error)
        return {
            success: false,
            error: `图片生成失败: ${error instanceof Error ? error.message : '未知错误'}`,
        }
    }
}

// ============================================
// Public Upload Action
// ============================================

/**
 * 上传图片文件
 * 支持 FormData 上传，用于前端拖拽/选择文件
 */
export async function uploadImage(formData: FormData): Promise<{ success: boolean; url?: string; error?: string }> {
    const session = await auth()
    if (!session?.user) {
        return { success: false, error: 'Unauthenticated' }
    }

    const file = formData.get('file') as File
    if (!file) {
        return { success: false, error: 'No file provided' }
    }

    // 验证文件类型
    if (!file.type.startsWith('image/')) {
        return { success: false, error: 'Invalid file type. Only images are allowed.' }
    }

    // 验证文件大小 (例如 5MB)
    if (file.size > 5 * 1024 * 1024) {
        return { success: false, error: 'File size too large. Limit is 5MB.' }
    }

    try {
        const arrayBuffer = await file.arrayBuffer()
        const buffer = Buffer.from(arrayBuffer)
        const base64 = buffer.toString('base64')
        const filename = file.name.replace(/[^a-zA-Z0-9.-]/g, '_')

        // 复用对象存储上传工具
        const url = await uploadBase64ImageToStorage(base64, file.type, filename)

        return { success: true, url }
    } catch (error) {
        console.error('[Upload Action] Error:', error)
        return { success: false, error: 'Upload failed' }
    }
}
