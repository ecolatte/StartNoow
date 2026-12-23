'use server'

import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import * as tencentcloud from 'tencentcloud-sdk-nodejs'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { uploadToObjectStorageWithKey } from '@/lib/storage/object-storage'

export interface EnterpriseVerificationActionResult {
  success: boolean
  message?: string
  workspace?: {
    id: string
    displayName: string | null
    taxId: string | null
    enterpriseVerificationStatus: 'UNVERIFIED' | 'VERIFIED' | 'DISPUTED'
    enterpriseVerifiedAt: Date | null
  }
}

interface TencentBizLicenseOcrResponse {
  Name?: unknown
  RegNum?: unknown
  [key: string]: unknown
}

interface TencentOcrClient {
  BizLicenseOCR(params: { ImageBase64: string }): Promise<TencentBizLicenseOcrResponse>
}

interface TencentCloudSdk {
  ocr: {
    v20181119: {
      Client: new (config: Record<string, unknown>) => TencentOcrClient
    }
  }
}

function createTencentOcrClient() {
  const secretId = process.env.TENCENT_SECRET_ID || process.env.TENCENT_COS_SECRET_ID || ''
  const secretKey = process.env.TENCENT_SECRET_KEY || process.env.TENCENT_COS_SECRET_KEY || ''
  const region = process.env.TENCENT_REGION || 'ap-shanghai'

  if (!secretId || !secretKey) {
    throw new Error('腾讯云 OCR 未配置，请设置 TENCENT_SECRET_ID 和 TENCENT_SECRET_KEY')
  }

  const OcrClient = (tencentcloud as unknown as TencentCloudSdk).ocr.v20181119.Client
  return new OcrClient({
    credential: {
      secretId,
      secretKey,
    },
    region,
    profile: {
      httpProfile: {
        endpoint: 'ocr.tencentcloudapi.com',
      },
    },
  })
}

function toJsonValue(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined {
  if (value === undefined) {
    return undefined
  }
  if (value === null) {
    return Prisma.JsonNull
  }
  return value as Prisma.InputJsonValue
}

function normalizeOcrText(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null
  }
  const normalized = String(value).trim()
  return normalized || null
}

function getEnterpriseVerificationFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || '')

  if (message.includes('OCR 未配置') || message.includes('TENCENT_SECRET')) {
    return '企业认证服务暂时不可用，请稍后再试或联系管理员'
  }

  if (message.includes('PDF') || message.includes('pdfjs') || message.includes('canvas')) {
    return 'PDF 解析失败，请上传清晰的图片格式营业执照，或稍后再试'
  }

  if (
    message.includes('Object.defineProperty')
    || message.includes('called on non-object')
    || message.includes('TencentCloudSDK')
    || message.includes('tencent')
    || message.includes('ocr.tencentcloudapi.com')
  ) {
    return '营业执照识别失败，请确认文件清晰完整后重试'
  }

  if (
    message.includes('对象存储')
    || message.includes('putObject')
    || message.includes('COS')
    || message.includes('cos.')
  ) {
    return '营业执照上传失败，请稍后重试'
  }

  return '企业认证失败，请稍后重试'
}

async function renderPdfFirstPageToPng(buffer: Buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    disableWorker: true,
  } as unknown as Parameters<typeof pdfjs.getDocument>[0]).promise

  if (pdf.numPages < 1) {
    throw new Error('PDF 文件没有可识别页面')
  }

  const page = await pdf.getPage(1)
  const viewport = page.getViewport({ scale: 2 })
  const { createCanvas } = await import(
    /* webpackIgnore: true */ '@napi-rs/canvas'
  ) as typeof import('@napi-rs/canvas')
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
  const canvasContext = canvas.getContext('2d')

  await page.render({
    canvas: canvas as unknown as HTMLCanvasElement,
    canvasContext: canvasContext as unknown as CanvasRenderingContext2D,
    viewport,
  }).promise

  return Buffer.from(await canvas.encode('png'))
}

async function assertWorkspaceOwner(userId: string, workspaceId: string) {
  const membership = await prisma.workspaceMember.findFirst({
    where: {
      userId,
      workspaceId,
      role: 'OWNER',
    },
    select: { id: true },
  })

  return Boolean(membership)
}

export async function verifyWorkspaceEnterprise(
  workspaceId: string,
  formData: FormData
): Promise<EnterpriseVerificationActionResult> {
  const session = await auth()
  const userId = session?.user?.id

  if (!userId) {
    return { success: false, message: '未登录' }
  }

  if (!workspaceId) {
    return { success: false, message: '缺少团队信息' }
  }

  const isOwner = await assertWorkspaceOwner(userId, workspaceId)
  if (!isOwner) {
    return { success: false, message: '仅团队所有者可以进行企业认证' }
  }

  const file = formData.get('license') as File | null
  if (!file) {
    return { success: false, message: '请上传营业执照文件' }
  }

  const normalizedType = (file.type || '').toLowerCase()
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const isPdf = normalizedType === 'application/pdf' || ext === 'pdf'
  const isSupportedImage =
    normalizedType === 'image/png'
    || normalizedType === 'image/jpeg'
    || ['png', 'jpg', 'jpeg'].includes(ext)

  if (!isSupportedImage && !isPdf) {
    return { success: false, message: '请上传 PNG、JPG、JPEG 或 PDF 格式的营业执照文件' }
  }

  if (file.size > 5 * 1024 * 1024) {
    return { success: false, message: '营业执照文件不能超过 5MB' }
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer())
    const ocrBuffer = isPdf ? await renderPdfFirstPageToPng(buffer) : buffer
    const storageMimeType = isPdf
      ? 'application/pdf'
      : file.type || (ext === 'png' ? 'image/png' : 'image/jpeg')
    const storageExt = isPdf ? 'pdf' : ext === 'png' ? 'png' : 'jpg'
    const uploadResult = await uploadToObjectStorageWithKey({
      buffer,
      mimeType: storageMimeType,
      filename: `business-license-${randomUUID()}.${storageExt}`,
      directory: 'enterprise-verifications',
    })

    const client = createTencentOcrClient()
    const response = await client.BizLicenseOCR({
      ImageBase64: ocrBuffer.toString('base64'),
    })

    const ocrName = normalizeOcrText(response?.Name)
    const ocrTaxId = normalizeOcrText(response?.RegNum)?.toUpperCase() || null

    if (!ocrName || !ocrTaxId) {
      await prisma.workspaceEnterpriseVerification.create({
        data: {
          workspaceId,
          submittedById: userId,
          licenseFileUrl: uploadResult.url,
          licenseFileKey: uploadResult.key,
          ocrName,
          ocrTaxId,
          ocrRawResponse: toJsonValue(response),
          status: 'DISPUTED',
          objectionReason: 'OCR 未识别到完整的企业名称或统一社会信用代码',
        },
      })
      return { success: false, message: '未识别到完整的企业名称或统一社会信用代码，请更换清晰文件后重试' }
    }

    const now = new Date()
    const workspace = await prisma.$transaction(async (tx) => {
      await tx.workspaceEnterpriseVerification.create({
        data: {
          workspaceId,
          submittedById: userId,
          licenseFileUrl: uploadResult.url,
          licenseFileKey: uploadResult.key,
          ocrName,
          ocrTaxId,
          ocrRawResponse: toJsonValue(response),
          status: 'VERIFIED',
        },
      })

      return tx.workspace.update({
        where: { id: workspaceId },
        data: {
          displayName: ocrName,
          taxId: ocrTaxId,
          enterpriseVerificationStatus: 'VERIFIED',
          enterpriseVerifiedAt: now,
        },
        select: {
          id: true,
          displayName: true,
          taxId: true,
          enterpriseVerificationStatus: true,
          enterpriseVerifiedAt: true,
        },
      })
    })

    revalidatePath('/settings')
    revalidatePath('/dashboard')

    return {
      success: true,
      message: '企业认证已完成',
      workspace,
    }
  } catch (error) {
    console.error('Verify workspace enterprise error:', error)
    return {
      success: false,
      message: getEnterpriseVerificationFailureMessage(error),
    }
  }
}

export async function submitWorkspaceEnterpriseVerificationObjection(
  workspaceId: string,
  reason: string
): Promise<EnterpriseVerificationActionResult> {
  const session = await auth()
  const userId = session?.user?.id

  if (!userId) {
    return { success: false, message: '未登录' }
  }

  const normalizedReason = reason.trim()
  if (!normalizedReason) {
    return { success: false, message: '请填写异议原因' }
  }

  const isOwner = await assertWorkspaceOwner(userId, workspaceId)
  if (!isOwner) {
    return { success: false, message: '仅团队所有者可以提交认证异议' }
  }

  try {
    const existing = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        displayName: true,
        taxId: true,
        enterpriseVerificationStatus: true,
      },
    })

    if (!existing || existing.enterpriseVerificationStatus === 'UNVERIFIED') {
      return { success: false, message: '当前团队尚未完成企业认证' }
    }

    const workspace = await prisma.$transaction(async (tx) => {
      await tx.workspaceEnterpriseVerification.create({
        data: {
          workspaceId,
          submittedById: userId,
          licenseFileUrl: '',
          ocrName: existing.displayName,
          ocrTaxId: existing.taxId,
          status: 'DISPUTED',
          objectionReason: normalizedReason,
        },
      })

      return tx.workspace.update({
        where: { id: workspaceId },
        data: {
          enterpriseVerificationStatus: 'DISPUTED',
        },
        select: {
          id: true,
          displayName: true,
          taxId: true,
          enterpriseVerificationStatus: true,
          enterpriseVerifiedAt: true,
        },
      })
    })

    revalidatePath('/settings')
    revalidatePath('/dashboard')

    return {
      success: true,
      message: '认证异议已提交',
      workspace,
    }
  } catch (error) {
    console.error('Submit enterprise verification objection error:', error)
    return {
      success: false,
      message: error instanceof Error ? error.message : '提交异议失败',
    }
  }
}
