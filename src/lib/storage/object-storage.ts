import { mkdir, readFile, writeFile } from 'fs/promises'
import path from 'path'
import COS from 'cos-nodejs-sdk-v5'

interface UploadToStorageParams {
  buffer: Buffer
  mimeType: string
  filename: string
  directory: string
  cacheControl?: string
}

interface UploadToStorageResult {
  url: string
  key: string
}

function getTencentCosCredentials() {
  const secretId =
    process.env.TENCENT_COS_SECRET_ID ||
    process.env.TENCENT_SECRET_ID ||
    process.env.TENCENT_SMS_SECRET_ID
  const secretKey =
    process.env.TENCENT_COS_SECRET_KEY ||
    process.env.TENCENT_SECRET_KEY ||
    process.env.TENCENT_SMS_SECRET_KEY

  if (!secretId || !secretKey) {
    return null
  }

  return { secretId, secretKey }
}

function getTencentCosConfig() {
  const bucket = process.env.TENCENT_COS_BUCKET || ''
  const region = process.env.TENCENT_COS_REGION || 'ap-shanghai'
  const credentials = getTencentCosCredentials()

  if (!bucket || !credentials) {
    return null
  }

  const baseUrl =
    process.env.TENCENT_COS_BASE_URL?.replace(/\/+$/, '') ||
    `https://${bucket}.cos.${region}.myqcloud.com`

  return {
    bucket,
    region,
    baseUrl,
    ...credentials,
  }
}

function getSafeFileName(filename: string): string {
  const baseName = path.basename(filename)
  return baseName.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function getSafeDirectory(directory: string): string {
  return directory.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9/_-]/g, '')
}

function buildObjectKey(directory: string, filename: string): string {
  const date = new Date().toISOString().slice(0, 10)
  return `${getSafeDirectory(directory)}/${date}/${getSafeFileName(filename)}`
}

/**
 * Uploads file content to object storage.
 * - Production: requires Tencent COS config.
 * - Non-production: falls back to local `public/uploads` for easier local development.
 */
export async function uploadToObjectStorageWithKey(params: UploadToStorageParams): Promise<UploadToStorageResult> {
  const objectKey = buildObjectKey(params.directory, params.filename)
  const cosConfig = getTencentCosConfig()

  if (cosConfig) {
    const cos = new COS({
      SecretId: cosConfig.secretId,
      SecretKey: cosConfig.secretKey,
    })

    await new Promise<void>((resolve, reject) => {
      cos.putObject(
        {
          Bucket: cosConfig.bucket,
          Region: cosConfig.region,
          Key: objectKey,
          Body: params.buffer,
          ContentType: params.mimeType,
          CacheControl: params.cacheControl || 'max-age=31536000',
        },
        (err) => {
          if (err) {
            reject(err)
            return
          }
          resolve()
        }
      )
    })

    return {
      url: `${cosConfig.baseUrl}/${objectKey}`,
      key: objectKey,
    }
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('对象存储未配置：请设置 TENCENT_COS_BUCKET / TENCENT_COS_SECRET_ID / TENCENT_COS_SECRET_KEY')
  }

  const localBaseDir = path.join(process.cwd(), 'public', 'uploads')
  const localFilePath = path.join(localBaseDir, objectKey)

  await mkdir(path.dirname(localFilePath), { recursive: true })
  await writeFile(localFilePath, params.buffer)

  return {
    url: `/uploads/${objectKey}`,
    key: objectKey,
  }
}

export async function uploadToObjectStorage(params: UploadToStorageParams): Promise<string> {
  const result = await uploadToObjectStorageWithKey(params)
  return result.url
}

export async function readObjectStorageBuffer(params: {
  storageUrl?: string | null
  storageKey?: string | null
}): Promise<Buffer> {
  if (params.storageUrl?.startsWith('/uploads/')) {
    const relativePath = params.storageUrl.replace(/^\/uploads\/+/, '')
    return readFile(path.join(process.cwd(), 'public', 'uploads', relativePath))
  }

  if (params.storageUrl?.startsWith('http://') || params.storageUrl?.startsWith('https://')) {
    const response = await fetch(params.storageUrl)
    if (!response.ok) {
      throw new Error(`对象存储读取失败: ${response.status}`)
    }
    return Buffer.from(await response.arrayBuffer())
  }

  if (params.storageKey) {
    return readFile(path.join(process.cwd(), 'public', 'uploads', params.storageKey))
  }

  throw new Error('缺少可读取的对象存储地址')
}
