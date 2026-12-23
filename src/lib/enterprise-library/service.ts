import { createHash, randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { Prisma, prisma } from '@/lib/prisma'
import type { EnterpriseAssetCandidateStatus, SensitivityLevel } from '@prisma/client'
import { readObjectStorageBuffer } from '@/lib/storage/object-storage'
import { uploadToObjectStorageWithKey } from '@/lib/storage/object-storage'
import {
  getEnterpriseLibraryFileLimit,
  getReadableFileSize,
  inferKnowledgeSourceTypeFromExt,
  isAllowedEnterpriseLibraryExt,
  normalizeFileExt,
} from './config'
import { createKnowledgeChunks, getApproxTokenCount } from './chunker'
import { indexKnowledgeChunks } from './indexer'
import { createEnterpriseLibraryActivity, createEnterpriseLibraryFieldActivities } from './activity'
import {
  assertEnterpriseLibraryPermission,
  assertProjectAccessIfProvided,
  getEnterpriseLibraryPermissions,
  canAgentAccessSource,
  normalizeEnterpriseLibraryAgentList,
} from './permissions'
import { generateKnowledgeSummary } from './summary'
import type {
  EnterpriseAssetCandidateItem,
  EnterpriseLibraryActionResult,
  EnterpriseLibraryDetail,
  EnterpriseLibraryListFilters,
  EnterpriseLibraryListItem,
  EnterpriseLibraryMetadataInput,
  EnterpriseLibraryPermissions,
  EnterpriseLibraryUploadInput,
} from './types'

const DEFAULT_RECOVERY_LIMIT = 5
const MAX_RECOVERY_LIMIT = 25
const DEFAULT_PROCESSING_STALE_AFTER_MINUTES = 15

function sanitizeFilenamePart(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90) || 'enterprise-file'
}

function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').trim()
}

function normalizeTags(tags?: string[]): string[] {
  return Array.from(new Set(
    (tags ?? [])
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 20)
  ))
}

function mapListItem(source: Prisma.KnowledgeSourceGetPayload<{
  include: {
    fileObject: {
      include: {
        uploadedBy: { select: { name: true; email: true } }
      }
    }
    project: { select: { id: true; name: true; color: true } }
  }
}>): EnterpriseLibraryListItem {
  return {
    id: source.id,
    projectId: source.projectId,
    project: source.project,
    title: source.title,
    description: source.description,
    sourceType: source.sourceType,
    sensitivityLevel: source.sensitivityLevel,
    allowedAgentTypes: source.allowedAgentTypes,
    deniedAgentTypes: source.deniedAgentTypes,
    canUseForExternalResponse: source.canUseForExternalResponse,
    requireHumanApproval: source.requireHumanApproval,
    tags: source.tags,
    parseStatus: source.parseStatus,
    summaryStatus: source.summaryStatus,
    indexStatus: source.indexStatus,
    chunkCount: source.chunkCount,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    file: {
      id: source.fileObject.id,
      originalName: source.fileObject.originalName,
      filename: source.fileObject.filename,
      fileExt: source.fileObject.fileExt,
      mimeType: source.fileObject.mimeType,
      fileSize: source.fileObject.fileSize,
      storageUrl: source.fileObject.storageUrl,
      status: source.fileObject.status,
      uploadedAt: source.fileObject.uploadedAt,
      uploadedByName: source.fileObject.uploadedBy.name || source.fileObject.uploadedBy.email,
    },
  }
}

function mapDetail(source: Prisma.KnowledgeSourceGetPayload<{
  include: {
    fileObject: {
      include: {
        uploadedBy: { select: { name: true; email: true } }
      }
    }
    project: { select: { id: true; name: true; color: true } }
    chunks: {
      orderBy: { chunkIndex: 'asc' }
      take: 10
    }
    assetCandidates: {
      orderBy: { createdAt: 'desc' }
      take: 10
    }
  }
}>): EnterpriseLibraryDetail {
  return {
    ...mapListItem(source),
    extractedText: source.extractedText,
    summary: source.summary,
    tokenCount: source.tokenCount,
    lastError: source.lastError,
    lastProcessedAt: source.lastProcessedAt,
    chunks: source.chunks.map((chunk) => ({
      id: chunk.id,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      sectionTitle: chunk.sectionTitle,
      pageNumber: chunk.pageNumber,
      sheetName: chunk.sheetName,
      slideNumber: chunk.slideNumber,
      tokenCount: chunk.tokenCount,
      embeddingStatus: chunk.embeddingStatus,
    })),
    assetCandidates: source.assetCandidates.map(mapAssetCandidateItem),
  }
}

function valueDiffers(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) !== JSON.stringify(right)
}

type EnterpriseAssetCandidateRecord = Prisma.EnterpriseAssetCandidateGetPayload<Record<string, never>>

function mapAssetCandidateItem(candidate: EnterpriseAssetCandidateRecord): EnterpriseAssetCandidateItem {
  return {
    id: candidate.id,
    sourceId: candidate.sourceId,
    sourceChunkIds: candidate.sourceChunkIds,
    assetType: candidate.assetType,
    title: candidate.title,
    content: candidate.content,
    structuredData: (candidate.structuredData as Record<string, unknown> | null) ?? null,
    suggestedSensitivityLevel: candidate.suggestedSensitivityLevel,
    suggestedAllowedAgentTypes: candidate.suggestedAllowedAgentTypes,
    confidence: candidate.confidence,
    importance: candidate.importance,
    evidence: (candidate.evidence as Record<string, unknown> | null) ?? null,
    status: candidate.status,
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
  }
}

function inferAssetCandidateType(sourceType: string): string {
  switch (sourceType) {
    case 'CONTRACT_TEMPLATE':
      return 'contract_template'
    case 'POLICY':
    case 'OPERATION_MANUAL':
      return 'business_rule'
    case 'FAQ':
      return 'faq_knowledge'
    case 'PRODUCT_INFO':
      return 'product_knowledge'
    case 'SERVICE_INFO':
      return 'service_standard'
    case 'SALES_MATERIAL':
      return 'sales_playbook'
    case 'BRAND_ASSET':
      return 'brand_asset'
    case 'PROJECT_DOCUMENT':
      return 'project_experience'
    default:
      return 'enterprise_knowledge'
  }
}

function buildHeuristicAssetCandidates(input: {
  source: {
    id: string
    title: string
    sourceType: string
    sensitivityLevel: SensitivityLevel
    allowedAgentTypes: string[]
    tags: string[]
    summary: string | null
    extractedText: string | null
  }
  chunkIds: string[]
}): Array<{
  assetType: string
  title: string
  content: string
  structuredData: Record<string, unknown>
  suggestedSensitivityLevel: SensitivityLevel
  suggestedAllowedAgentTypes: string[]
  confidence: number
  importance: number
  evidence: Record<string, unknown>
}> {
  const assetType = inferAssetCandidateType(input.source.sourceType)
  const content = (input.source.summary || input.source.extractedText || '').trim()
  const preview = content.slice(0, 1600)

  if (!preview) {
    return []
  }

  return [{
    assetType,
    title: `${input.source.title} / 资产候选`,
    content: preview,
    structuredData: {
      sourceType: input.source.sourceType,
      tags: input.source.tags,
      generation: 'heuristic_v1',
    },
    suggestedSensitivityLevel: input.source.sensitivityLevel,
    suggestedAllowedAgentTypes: input.source.allowedAgentTypes,
    confidence: input.source.summary ? 0.68 : 0.52,
    importance: input.source.sourceType === 'CUSTOM' ? 0.45 : 0.62,
    evidence: {
      sourceId: input.source.id,
      sourceChunkIds: input.chunkIds,
      basis: input.source.summary ? 'summary' : 'extractedText',
    },
  }]
}

async function findEnterpriseLibraryFullTextSourceIds(input: {
  workspaceId: string
  query: string
}): Promise<string[]> {
  const query = input.query.trim()
  if (!query) return []

  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH q AS (
      SELECT websearch_to_tsquery('pg_catalog.simple'::regconfig, ${query}) AS query
    ),
    ranked AS (
      SELECT
        ks.id,
        GREATEST(
          ts_rank_cd(
            to_tsvector(
              'pg_catalog.simple'::regconfig,
              coalesce(ks.title, '') || ' ' ||
              coalesce(ks.description, '') || ' ' ||
              coalesce(ks.summary, '') || ' ' ||
              coalesce(ks."extractedText", '') || ' ' ||
              array_to_string(ks.tags, ' ')
            ),
            q.query
          ),
          COALESCE(MAX(
            ts_rank_cd(
              to_tsvector(
                'pg_catalog.simple'::regconfig,
                coalesce(kc.content, '') || ' ' ||
                coalesce(kc.summary, '') || ' ' ||
                coalesce(kc."sectionTitle", '') || ' ' ||
                coalesce(kc."sheetName", '')
              ),
              q.query
            )
          ), 0)
        ) AS rank,
        bool_or(fo."originalName" ILIKE ('%' || ${query} || '%')) AS filename_match
      FROM knowledge_sources ks
      JOIN file_objects fo ON fo.id = ks."fileObjectId"
      LEFT JOIN knowledge_chunks kc ON kc."sourceId" = ks.id
      CROSS JOIN q
      WHERE ks."workspaceId" = ${input.workspaceId}
      GROUP BY ks.id, q.query
      HAVING
        to_tsvector(
          'pg_catalog.simple'::regconfig,
          coalesce(ks.title, '') || ' ' ||
          coalesce(ks.description, '') || ' ' ||
          coalesce(ks.summary, '') || ' ' ||
          coalesce(ks."extractedText", '') || ' ' ||
          array_to_string(ks.tags, ' ')
        ) @@ q.query
        OR (
          coalesce(ks.title, '') || ' ' ||
          coalesce(ks.description, '') || ' ' ||
          coalesce(ks.summary, '') || ' ' ||
          coalesce(ks."extractedText", '') || ' ' ||
          array_to_string(ks.tags, ' ')
        ) ILIKE ('%' || ${query} || '%')
        OR bool_or(
          to_tsvector(
            'pg_catalog.simple'::regconfig,
            coalesce(kc.content, '') || ' ' ||
            coalesce(kc.summary, '') || ' ' ||
            coalesce(kc."sectionTitle", '') || ' ' ||
            coalesce(kc."sheetName", '')
          ) @@ q.query
        )
        OR bool_or(
          (
            coalesce(kc.content, '') || ' ' ||
            coalesce(kc.summary, '') || ' ' ||
            coalesce(kc."sectionTitle", '') || ' ' ||
            coalesce(kc."sheetName", '')
          ) ILIKE ('%' || ${query} || '%')
        )
        OR bool_or(fo."originalName" ILIKE ('%' || ${query} || '%'))
    )
    SELECT id
    FROM ranked
    ORDER BY filename_match DESC, rank DESC
    LIMIT 200
  `

  return rows.map((row) => row.id)
}

export async function getEnterpriseLibraryUserPermissions(
  userId: string | undefined,
  workspaceId: string
): Promise<EnterpriseLibraryPermissions> {
  return getEnterpriseLibraryPermissions(userId, workspaceId)
}

export function validateEnterpriseLibraryFile(file: {
  name: string
  size: number
}): { ext: string; error?: string } {
  const ext = normalizeFileExt(file.name)
  if (!isAllowedEnterpriseLibraryExt(ext)) {
    return { ext, error: '这个文件暂不支持' }
  }

  const limit = getEnterpriseLibraryFileLimit(ext)
  if (limit !== null && file.size > limit) {
    return {
      ext,
      error: `文件太大，请压缩后上传。${ext.toUpperCase()} 最大支持 ${getReadableFileSize(limit)}`,
    }
  }

  return { ext }
}

export async function createEnterpriseLibrarySourceFromUpload(input: {
  userId: string
  file: File
  metadata: EnterpriseLibraryUploadInput
}): Promise<EnterpriseLibraryActionResult<{ sourceId: string }>> {
  try {
    await assertEnterpriseLibraryPermission(input.userId, input.metadata.workspaceId, 'CREATE')
    await assertProjectAccessIfProvided(input.userId, input.metadata.projectId, input.metadata.workspaceId)

    const validation = validateEnterpriseLibraryFile(input.file)
    if (validation.error) {
      return { success: false, message: validation.error }
    }

    const ext = validation.ext
    const bytes = await input.file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const checksum = createHash('sha256').update(buffer).digest('hex')
    const fileId = randomUUID()
    const filename = `${sanitizeFilenamePart(stripExtension(input.file.name))}-${fileId}.${ext}`
    const directory = `workspaces/${input.metadata.workspaceId}/enterprise-library`
    const upload = await uploadToObjectStorageWithKey({
      buffer,
      mimeType: input.file.type || 'application/octet-stream',
      filename,
      directory,
      cacheControl: 'private, max-age=31536000',
    })

    const title = input.metadata.title?.trim()
      || stripExtension(input.file.name)
      || input.file.name
    const sourceType = input.metadata.sourceType ?? inferKnowledgeSourceTypeFromExt(ext)
    const sensitivityLevel = input.metadata.sensitivityLevel ?? 'INTERNAL'

    const source = await prisma.$transaction(async (tx) => {
      const fileObject = await tx.fileObject.create({
        data: {
          workspaceId: input.metadata.workspaceId,
          projectId: input.metadata.projectId || null,
          filename,
          originalName: input.file.name,
          fileExt: ext,
          mimeType: input.file.type || 'application/octet-stream',
          fileSize: input.file.size,
          storageKey: upload.key,
          storageUrl: upload.url,
          checksum,
          status: 'UPLOADED',
          uploadedById: input.userId,
        },
      })

      return tx.knowledgeSource.create({
        data: {
          workspaceId: input.metadata.workspaceId,
          projectId: input.metadata.projectId || null,
          fileObjectId: fileObject.id,
          title,
          description: input.metadata.description?.trim() || null,
          sourceType,
          sensitivityLevel,
          tags: normalizeTags(input.metadata.tags),
          createdById: input.userId,
        },
      })
    })

    void createEnterpriseLibraryActivity({
      workspaceId: input.metadata.workspaceId,
      userId: input.userId,
      action: 'UPLOADED',
      sourceId: source.id,
      fileObjectId: source.fileObjectId,
      metadata: {
        title: source.title,
        sourceType,
        sensitivityLevel,
        fileExt: ext,
        fileSize: input.file.size,
        projectId: source.projectId,
      },
    })

    void processKnowledgeSource({
      sourceId: source.id,
      buffer,
      userId: input.userId,
    }).catch((error) => {
      console.error('[EnterpriseLibrary] Async processing failed:', error)
    })

    revalidatePath('/dashboard')
    return { success: true, data: { sourceId: source.id }, message: '资料已上传，正在解析' }
  } catch (error) {
    console.error('[EnterpriseLibrary] Upload failed:', error)
    return {
      success: false,
      message: error instanceof Error ? error.message : '上传失败',
    }
  }
}

export async function processKnowledgeSource(input: {
  sourceId: string
  buffer?: Buffer
  userId?: string
}): Promise<void> {
  const source = await prisma.knowledgeSource.findUnique({
    where: { id: input.sourceId },
    include: { fileObject: true },
  })

  if (!source) {
    throw new Error('资料不存在')
  }

  const buffer = input.buffer
    ?? await readObjectStorageBuffer({
      storageUrl: source.fileObject.storageUrl,
      storageKey: source.fileObject.storageKey,
    })

  await prisma.fileObject.update({
    where: { id: source.fileObjectId },
    data: { status: 'PROCESSING' },
  })
  await prisma.knowledgeSource.update({
    where: { id: input.sourceId },
    data: {
      parseStatus: 'PROCESSING',
      summaryStatus: 'PENDING',
      indexStatus: 'PENDING',
      lastError: null,
      lastProcessedAt: new Date(),
    },
  })

  void createEnterpriseLibraryActivity({
    workspaceId: source.workspaceId,
    userId: input.userId ?? source.createdById,
    action: 'PARSE_STARTED',
    sourceId: source.id,
    fileObjectId: source.fileObjectId,
    metadata: {
      fileExt: source.fileObject.fileExt,
      mimeType: source.fileObject.mimeType,
    },
  })

  try {
    const { parseEnterpriseLibraryFile } = await import('./parser')
    const parsed = await parseEnterpriseLibraryFile({
      buffer,
      ext: source.fileObject.fileExt,
      mimeType: source.fileObject.mimeType,
      originalName: source.fileObject.originalName,
    })

    const sections = parsed.sections.length > 0
      ? parsed.sections
      : parsed.text
        ? [{ content: parsed.text }]
        : []
    const chunks = createKnowledgeChunks(sections)
    const tokenCount = getApproxTokenCount(parsed.text)

    await prisma.$transaction(async (tx) => {
      await tx.knowledgeChunk.deleteMany({
        where: { sourceId: source.id },
      })

      if (chunks.length > 0) {
        await tx.knowledgeChunk.createMany({
          data: chunks.map((chunk) => ({
            workspaceId: source.workspaceId,
            sourceId: source.id,
            chunkIndex: chunk.chunkIndex,
            content: chunk.content,
            sectionTitle: chunk.sectionTitle,
            pageNumber: chunk.pageNumber,
            sheetName: chunk.sheetName,
            slideNumber: chunk.slideNumber,
            tokenCount: getApproxTokenCount(chunk.content),
            sensitivityLevel: source.sensitivityLevel,
            metadata: chunk.metadata ? (chunk.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
          })),
        })
      }

      await tx.knowledgeSource.update({
        where: { id: source.id },
        data: {
          extractedText: parsed.text || null,
          tokenCount,
          chunkCount: chunks.length,
          parseStatus: sections.length > 0 || parsed.text ? 'COMPLETED' : 'SKIPPED',
          summaryStatus: parsed.text ? 'PROCESSING' : 'SKIPPED',
          indexStatus: chunks.length > 0 ? 'PENDING' : 'SKIPPED',
          extractionMetadata: parsed.metadata ? (parsed.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
          lastProcessedAt: new Date(),
        },
      })
    })

    if (parsed.text) {
      const summary = await generateKnowledgeSummary({
        title: source.title,
        text: parsed.text,
        sensitivityLevel: source.sensitivityLevel,
        tags: source.tags,
      })

      await prisma.knowledgeSource.update({
        where: { id: source.id },
        data: {
          summary,
          summaryStatus: 'COMPLETED',
        },
      })
    }

    if (chunks.length > 0) {
      const shouldCreateEmbeddings = Boolean(process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY)
      if (shouldCreateEmbeddings) {
        await indexKnowledgeChunks({
          sourceId: source.id,
          userId: input.userId,
          workspaceId: source.workspaceId,
        })
      } else {
        await prisma.knowledgeSource.update({
          where: { id: source.id },
          data: { indexStatus: 'SKIPPED' },
        })
        await prisma.knowledgeChunk.updateMany({
          where: { sourceId: source.id },
          data: { embeddingStatus: 'SKIPPED' },
        })
      }
    }

    await prisma.fileObject.update({
      where: { id: source.fileObjectId },
      data: { status: 'PROCESSED' },
    })

    void createEnterpriseLibraryActivity({
      workspaceId: source.workspaceId,
      userId: input.userId ?? source.createdById,
      action: 'PARSE_COMPLETED',
      sourceId: source.id,
      fileObjectId: source.fileObjectId,
      metadata: {
        parseStatus: 'COMPLETED',
        summaryStatus: parsed.text ? 'COMPLETED' : 'SKIPPED',
        indexStatus: chunks.length > 0 ? 'COMPLETED' : 'SKIPPED',
        chunkCount: chunks.length,
        tokenCount,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[EnterpriseLibrary] Processing failed:', error)
    await prisma.knowledgeSource.update({
      where: { id: source.id },
      data: {
        parseStatus: 'FAILED',
        summaryStatus: 'SKIPPED',
        indexStatus: 'SKIPPED',
        lastError: message || '解析失败',
        lastProcessedAt: new Date(),
      },
    })
    await prisma.fileObject.update({
      where: { id: source.fileObjectId },
      data: { status: 'FAILED' },
    })

    void createEnterpriseLibraryActivity({
      workspaceId: source.workspaceId,
      userId: input.userId ?? source.createdById,
      action: 'PARSE_FAILED',
      sourceId: source.id,
      fileObjectId: source.fileObjectId,
      metadata: {
        error: message || '解析失败',
      },
    })
  }
}

export async function listEnterpriseLibrarySources(input: {
  userId: string
  workspaceId: string
  filters?: EnterpriseLibraryListFilters
}): Promise<EnterpriseLibraryListItem[]> {
  await assertEnterpriseLibraryPermission(input.userId, input.workspaceId, 'READ')

  const filters = input.filters ?? {}
  const and: Prisma.KnowledgeSourceWhereInput[] = [
    { workspaceId: input.workspaceId },
    { fileObject: { status: { notIn: ['ARCHIVED', 'DELETED'] } } },
  ]

  if (filters.sourceType && filters.sourceType !== 'ALL') {
    and.push({ sourceType: filters.sourceType })
  }

  if (filters.sensitivityLevel && filters.sensitivityLevel !== 'ALL') {
    and.push({ sensitivityLevel: filters.sensitivityLevel })
  }

  if (filters.parseStatus && filters.parseStatus !== 'ALL') {
    and.push({ parseStatus: filters.parseStatus })
  }

  if (filters.fileExt && filters.fileExt !== 'ALL') {
    and.push({ fileObject: { fileExt: filters.fileExt } })
  }

  if (filters.query?.trim()) {
    const matchedIds = await findEnterpriseLibraryFullTextSourceIds({
      workspaceId: input.workspaceId,
      query: filters.query,
    })
    if (matchedIds.length === 0) {
      return []
    }
    and.push({ id: { in: matchedIds } })
  }

  const sources = await prisma.knowledgeSource.findMany({
    where: { AND: and },
    include: {
      fileObject: {
        include: {
          uploadedBy: { select: { name: true, email: true } },
        },
      },
      project: {
        select: { id: true, name: true, color: true },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: 200,
  })

  const filteredSources = filters.agentType && filters.agentType !== 'ALL'
    ? sources.filter((source) => canAgentAccessSource({
      agentType: filters.agentType as string,
      sensitivityLevel: source.sensitivityLevel,
      allowedAgentTypes: source.allowedAgentTypes,
      deniedAgentTypes: source.deniedAgentTypes,
    }))
    : sources

  return filteredSources.map(mapListItem)
}

export async function getEnterpriseLibrarySourceDetail(input: {
  userId: string
  workspaceId: string
  sourceId: string
}): Promise<EnterpriseLibraryDetail | null> {
  await assertEnterpriseLibraryPermission(input.userId, input.workspaceId, 'READ')

  const source = await prisma.knowledgeSource.findFirst({
    where: {
      id: input.sourceId,
      workspaceId: input.workspaceId,
      fileObject: { status: { notIn: ['ARCHIVED', 'DELETED'] } },
    },
    include: {
      fileObject: {
        include: {
          uploadedBy: { select: { name: true, email: true } },
        },
      },
      project: {
        select: { id: true, name: true, color: true },
      },
      chunks: {
        orderBy: { chunkIndex: 'asc' },
        take: 10,
      },
      assetCandidates: {
        orderBy: { createdAt: 'desc' },
        take: 10,
      },
    },
  })

  return source ? mapDetail(source) : null
}

export async function updateEnterpriseLibrarySource(input: {
  userId: string
  workspaceId: string
  sourceId: string
  data: EnterpriseLibraryMetadataInput
}): Promise<EnterpriseLibraryActionResult> {
  try {
    await assertEnterpriseLibraryPermission(input.userId, input.workspaceId, 'UPDATE')

    const existing = await prisma.knowledgeSource.findFirst({
      where: {
        id: input.sourceId,
        workspaceId: input.workspaceId,
      },
      select: {
        id: true,
        title: true,
        description: true,
        sourceType: true,
        sensitivityLevel: true,
        allowedAgentTypes: true,
        deniedAgentTypes: true,
        canUseForExternalResponse: true,
        requireHumanApproval: true,
        tags: true,
        projectId: true,
        fileObjectId: true,
      },
    })

    if (!existing) {
      return { success: false, message: '资料不存在' }
    }

    await assertProjectAccessIfProvided(input.userId, input.data.projectId, input.workspaceId)

    const sensitivityLevel = input.data.sensitivityLevel
    const canUseForExternalResponse =
      sensitivityLevel === 'CONFIDENTIAL' || sensitivityLevel === 'RESTRICTED'
        ? false
        : input.data.canUseForExternalResponse

    const updateData: Prisma.KnowledgeSourceUpdateInput = {
      ...(input.data.title !== undefined ? { title: input.data.title.trim() || '未命名资料' } : {}),
      ...(input.data.description !== undefined ? { description: input.data.description?.trim() || null } : {}),
      ...(input.data.sourceType !== undefined ? { sourceType: input.data.sourceType } : {}),
      ...(input.data.sensitivityLevel !== undefined ? { sensitivityLevel: input.data.sensitivityLevel } : {}),
      ...(input.data.allowedAgentTypes !== undefined ? { allowedAgentTypes: normalizeEnterpriseLibraryAgentList(input.data.allowedAgentTypes) } : {}),
      ...(input.data.deniedAgentTypes !== undefined ? { deniedAgentTypes: normalizeEnterpriseLibraryAgentList(input.data.deniedAgentTypes) } : {}),
      ...(input.data.canUseForExternalResponse !== undefined ? { canUseForExternalResponse: canUseForExternalResponse ?? false } : {}),
      ...(input.data.requireHumanApproval !== undefined ? { requireHumanApproval: input.data.requireHumanApproval } : {}),
      ...(input.data.tags !== undefined ? { tags: normalizeTags(input.data.tags) } : {}),
      ...(input.data.projectId !== undefined ? { project: input.data.projectId ? { connect: { id: input.data.projectId } } : { disconnect: true } } : {}),
    }

    await prisma.knowledgeSource.update({
      where: { id: input.sourceId },
      data: updateData,
    })

    const normalizedAllowedAgentTypes = input.data.allowedAgentTypes !== undefined
      ? normalizeEnterpriseLibraryAgentList(input.data.allowedAgentTypes)
      : existing.allowedAgentTypes
    const normalizedDeniedAgentTypes = input.data.deniedAgentTypes !== undefined
      ? normalizeEnterpriseLibraryAgentList(input.data.deniedAgentTypes)
      : existing.deniedAgentTypes
    const normalizedTags = input.data.tags !== undefined
      ? normalizeTags(input.data.tags)
      : existing.tags
    const nextProjectId = input.data.projectId === undefined ? existing.projectId : input.data.projectId
    const nextCanUseForExternalResponse = input.data.canUseForExternalResponse !== undefined
      ? canUseForExternalResponse ?? false
      : existing.canUseForExternalResponse
    const nextRequireHumanApproval = input.data.requireHumanApproval !== undefined
      ? input.data.requireHumanApproval
      : existing.requireHumanApproval

    const changes: Array<{ field: string; oldValue: unknown; newValue: unknown }> = []
    if (input.data.title !== undefined && valueDiffers(existing.title, updateData.title ?? existing.title)) {
      changes.push({ field: 'title', oldValue: existing.title, newValue: updateData.title ?? existing.title })
    }
    if (input.data.description !== undefined && valueDiffers(existing.description, updateData.description ?? existing.description)) {
      changes.push({ field: 'description', oldValue: existing.description, newValue: updateData.description ?? existing.description })
    }
    if (input.data.sourceType !== undefined && valueDiffers(existing.sourceType, input.data.sourceType)) {
      changes.push({ field: 'sourceType', oldValue: existing.sourceType, newValue: input.data.sourceType })
    }
    if (input.data.sensitivityLevel !== undefined && valueDiffers(existing.sensitivityLevel, input.data.sensitivityLevel)) {
      changes.push({ field: 'sensitivityLevel', oldValue: existing.sensitivityLevel, newValue: input.data.sensitivityLevel })
    }
    if (input.data.allowedAgentTypes !== undefined && valueDiffers(existing.allowedAgentTypes, normalizedAllowedAgentTypes)) {
      changes.push({ field: 'allowedAgentTypes', oldValue: existing.allowedAgentTypes, newValue: normalizedAllowedAgentTypes })
    }
    if (input.data.deniedAgentTypes !== undefined && valueDiffers(existing.deniedAgentTypes, normalizedDeniedAgentTypes)) {
      changes.push({ field: 'deniedAgentTypes', oldValue: existing.deniedAgentTypes, newValue: normalizedDeniedAgentTypes })
    }
    if (input.data.canUseForExternalResponse !== undefined && valueDiffers(existing.canUseForExternalResponse, nextCanUseForExternalResponse)) {
      changes.push({ field: 'canUseForExternalResponse', oldValue: existing.canUseForExternalResponse, newValue: nextCanUseForExternalResponse })
    }
    if (input.data.requireHumanApproval !== undefined && valueDiffers(existing.requireHumanApproval, nextRequireHumanApproval)) {
      changes.push({ field: 'requireHumanApproval', oldValue: existing.requireHumanApproval, newValue: nextRequireHumanApproval })
    }
    if (input.data.tags !== undefined && valueDiffers(existing.tags, normalizedTags)) {
      changes.push({ field: 'tags', oldValue: existing.tags, newValue: normalizedTags })
    }
    if (input.data.projectId !== undefined && valueDiffers(existing.projectId, nextProjectId || null)) {
      changes.push({ field: 'projectId', oldValue: existing.projectId, newValue: nextProjectId || null })
    }

    if (input.data.sensitivityLevel && input.data.sensitivityLevel !== existing.sensitivityLevel) {
      await prisma.knowledgeChunk.updateMany({
        where: { sourceId: input.sourceId },
        data: { sensitivityLevel: input.data.sensitivityLevel },
      })
    }

    if (input.data.projectId !== undefined) {
      await prisma.fileObject.update({
        where: { id: existing.fileObjectId },
        data: { projectId: input.data.projectId || null },
      })
    }

    if (changes.length > 0) {
      void createEnterpriseLibraryFieldActivities({
        workspaceId: input.workspaceId,
        userId: input.userId,
        sourceId: input.sourceId,
        fileObjectId: existing.fileObjectId,
        changes,
      })
    }

    revalidatePath('/dashboard')
    return { success: true, message: '资料设置已更新' }
  } catch (error) {
    console.error('[EnterpriseLibrary] Update failed:', error)
    return { success: false, message: error instanceof Error ? error.message : '更新失败' }
  }
}

export async function generateEnterpriseAssetCandidates(input: {
  userId: string
  workspaceId: string
  sourceId: string
}): Promise<EnterpriseLibraryActionResult<{ candidates: EnterpriseAssetCandidateItem[] }>> {
  try {
    await assertEnterpriseLibraryPermission(input.userId, input.workspaceId, 'UPDATE')

    const source = await prisma.knowledgeSource.findFirst({
      where: {
        id: input.sourceId,
        workspaceId: input.workspaceId,
        fileObject: { status: { notIn: ['ARCHIVED', 'DELETED'] } },
      },
      include: {
        chunks: {
          orderBy: { chunkIndex: 'asc' },
          take: 8,
          select: { id: true },
        },
      },
    })

    if (!source) {
      return { success: false, message: '资料不存在' }
    }

    const candidates = buildHeuristicAssetCandidates({
      source: {
        id: source.id,
        title: source.title,
        sourceType: source.sourceType,
        sensitivityLevel: source.sensitivityLevel,
        allowedAgentTypes: source.allowedAgentTypes,
        tags: source.tags,
        summary: source.summary,
        extractedText: source.extractedText,
      },
      chunkIds: source.chunks.map((chunk) => chunk.id),
    })

    if (candidates.length === 0) {
      await prisma.knowledgeSource.update({
        where: { id: source.id },
        data: {
          assetCandidateStatus: 'NEEDS_REVIEW',
          assetCandidateType: null,
        },
      })
      return { success: false, message: '当前资料没有足够文本生成资产候选' }
    }

    await prisma.enterpriseAssetCandidate.deleteMany({
      where: {
        sourceId: source.id,
        status: 'PENDING',
      },
    })

    const created = await Promise.all(
      candidates.map((candidate) =>
        prisma.enterpriseAssetCandidate.create({
          data: {
            workspaceId: input.workspaceId,
            sourceId: source.id,
            sourceChunkIds: candidate.evidence.sourceChunkIds as string[],
            assetType: candidate.assetType,
            title: candidate.title,
            content: candidate.content,
            structuredData: candidate.structuredData as Prisma.InputJsonValue,
            suggestedSensitivityLevel: candidate.suggestedSensitivityLevel,
            suggestedAllowedAgentTypes: candidate.suggestedAllowedAgentTypes,
            confidence: candidate.confidence,
            importance: candidate.importance,
            evidence: candidate.evidence as Prisma.InputJsonValue,
            status: 'PENDING',
          },
        })
      )
    )

    await prisma.knowledgeSource.update({
      where: { id: source.id },
      data: {
        assetCandidateStatus: 'PENDING',
        assetCandidateType: created[0]?.assetType ?? null,
      },
    })

    void createEnterpriseLibraryActivity({
      workspaceId: input.workspaceId,
      userId: input.userId,
      action: 'ASSET_CANDIDATES_GENERATED',
      sourceId: source.id,
      fileObjectId: source.fileObjectId,
      metadata: {
        count: created.length,
        assetTypes: created.map((candidate) => candidate.assetType),
      },
    })

    revalidatePath('/dashboard')
    return {
      success: true,
      message: '已生成企业资产候选',
      data: { candidates: created.map(mapAssetCandidateItem) },
    }
  } catch (error) {
    console.error('[EnterpriseLibrary] Generate asset candidates failed:', error)
    return { success: false, message: error instanceof Error ? error.message : '生成资产候选失败' }
  }
}

export async function updateEnterpriseAssetCandidateStatus(input: {
  userId: string
  workspaceId: string
  candidateId: string
  status: Extract<EnterpriseAssetCandidateStatus, 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW'>
}): Promise<EnterpriseLibraryActionResult<{ candidate: EnterpriseAssetCandidateItem }>> {
  try {
    await assertEnterpriseLibraryPermission(input.userId, input.workspaceId, 'UPDATE')

    const existing = await prisma.enterpriseAssetCandidate.findFirst({
      where: {
        id: input.candidateId,
        workspaceId: input.workspaceId,
      },
    })

    if (!existing) {
      return { success: false, message: '资产候选不存在' }
    }

    const candidate = await prisma.enterpriseAssetCandidate.update({
      where: { id: input.candidateId },
      data: { status: input.status },
    })

    if (candidate.sourceId) {
      const pendingCount = await prisma.enterpriseAssetCandidate.count({
        where: {
          sourceId: candidate.sourceId,
          status: 'PENDING',
        },
      })
      await prisma.knowledgeSource.update({
        where: { id: candidate.sourceId },
        data: {
          assetCandidateStatus: pendingCount > 0 ? 'PENDING' : input.status,
          assetCandidateType: candidate.assetType,
        },
      })
    }

    void createEnterpriseLibraryActivity({
      workspaceId: input.workspaceId,
      userId: input.userId,
      action: 'ASSET_CANDIDATE_STATUS_CHANGED',
      sourceId: candidate.sourceId,
      field: 'assetCandidateStatus',
      oldValue: existing.status,
      newValue: input.status,
      metadata: {
        candidateId: candidate.id,
        assetType: candidate.assetType,
      },
    })

    revalidatePath('/dashboard')
    return {
      success: true,
      message: '资产候选状态已更新',
      data: { candidate: mapAssetCandidateItem(candidate) },
    }
  } catch (error) {
    console.error('[EnterpriseLibrary] Update asset candidate failed:', error)
    return { success: false, message: error instanceof Error ? error.message : '更新资产候选失败' }
  }
}

export async function archiveEnterpriseLibrarySource(input: {
  userId: string
  workspaceId: string
  sourceId: string
}): Promise<EnterpriseLibraryActionResult> {
  try {
    await assertEnterpriseLibraryPermission(input.userId, input.workspaceId, 'DELETE')

    const source = await prisma.knowledgeSource.findFirst({
      where: { id: input.sourceId, workspaceId: input.workspaceId },
      select: { fileObjectId: true },
    })

    if (!source) {
      return { success: false, message: '资料不存在' }
    }

    await prisma.fileObject.update({
      where: { id: source.fileObjectId },
      data: { status: 'ARCHIVED' },
    })

    void createEnterpriseLibraryActivity({
      workspaceId: input.workspaceId,
      userId: input.userId,
      action: 'ARCHIVED',
      sourceId: input.sourceId,
      fileObjectId: source.fileObjectId,
    })

    revalidatePath('/dashboard')
    return { success: true, message: '资料已归档' }
  } catch (error) {
    console.error('[EnterpriseLibrary] Archive failed:', error)
    return { success: false, message: error instanceof Error ? error.message : '归档失败' }
  }
}

export async function deleteEnterpriseLibrarySource(input: {
  userId: string
  workspaceId: string
  sourceId: string
}): Promise<EnterpriseLibraryActionResult> {
  try {
    await assertEnterpriseLibraryPermission(input.userId, input.workspaceId, 'DELETE')

    const source = await prisma.knowledgeSource.findFirst({
      where: { id: input.sourceId, workspaceId: input.workspaceId },
      select: { fileObjectId: true },
    })

    if (!source) {
      return { success: false, message: '资料不存在' }
    }

    await prisma.fileObject.update({
      where: { id: source.fileObjectId },
      data: { status: 'DELETED' },
    })

    void createEnterpriseLibraryActivity({
      workspaceId: input.workspaceId,
      userId: input.userId,
      action: 'DELETED',
      sourceId: input.sourceId,
      fileObjectId: source.fileObjectId,
    })

    revalidatePath('/dashboard')
    return { success: true, message: '资料已删除' }
  } catch (error) {
    console.error('[EnterpriseLibrary] Delete failed:', error)
    return { success: false, message: error instanceof Error ? error.message : '删除失败' }
  }
}

export async function retryEnterpriseLibraryParsing(input: {
  userId: string
  workspaceId: string
  sourceId: string
}): Promise<EnterpriseLibraryActionResult> {
  try {
    await assertEnterpriseLibraryPermission(input.userId, input.workspaceId, 'UPDATE')

    const source = await prisma.knowledgeSource.findFirst({
      where: { id: input.sourceId, workspaceId: input.workspaceId },
      select: { id: true },
    })

    if (!source) {
      return { success: false, message: '资料不存在' }
    }

    void processKnowledgeSource({
      sourceId: input.sourceId,
      userId: input.userId,
    }).catch((error) => {
      console.error('[EnterpriseLibrary] Retry async processing failed:', error)
    })

    void createEnterpriseLibraryActivity({
      workspaceId: input.workspaceId,
      userId: input.userId,
      action: 'RETRY_PARSE',
      sourceId: input.sourceId,
    })

    return { success: true, message: '已开始重新解析' }
  } catch (error) {
    console.error('[EnterpriseLibrary] Retry failed:', error)
    return { success: false, message: error instanceof Error ? error.message : '重试失败' }
  }
}

export async function recoverEnterpriseLibraryProcessingJobs(input: {
  limit?: number
  staleAfterMinutes?: number
  dryRun?: boolean
  waitForCompletion?: boolean
  userId?: string
} = {}): Promise<{
  dryRun: boolean
  waitForCompletion: boolean
  staleBefore: Date
  scanned: number
  queued: number
  completed: number
  failed: number
  sourceIds: string[]
  failures: Array<{ sourceId: string; error: string }>
}> {
  const limit = Math.min(
    Math.max(1, input.limit ?? DEFAULT_RECOVERY_LIMIT),
    MAX_RECOVERY_LIMIT
  )
  const staleAfterMinutes = Math.max(1, input.staleAfterMinutes ?? DEFAULT_PROCESSING_STALE_AFTER_MINUTES)
  const staleBefore = new Date(Date.now() - staleAfterMinutes * 60 * 1000)

  const staleProcessingCondition = {
    OR: [
      { lastProcessedAt: null },
      { lastProcessedAt: { lt: staleBefore } },
    ],
  }

  const sources = await prisma.knowledgeSource.findMany({
    where: {
      fileObject: { status: { notIn: ['ARCHIVED', 'DELETED'] } },
      OR: [
        { parseStatus: 'PENDING' },
        { parseStatus: 'PROCESSING', ...staleProcessingCondition },
        { summaryStatus: 'PROCESSING', ...staleProcessingCondition },
        { indexStatus: 'PROCESSING', ...staleProcessingCondition },
      ],
    },
    select: {
      id: true,
      createdById: true,
    },
    orderBy: [
      { lastProcessedAt: 'asc' },
      { createdAt: 'asc' },
    ],
    take: limit,
  })

  const sourceIds = sources.map((source) => source.id)

  if (input.dryRun || sources.length === 0) {
    return {
      dryRun: Boolean(input.dryRun),
      waitForCompletion: Boolean(input.waitForCompletion),
      staleBefore,
      scanned: sources.length,
      queued: 0,
      completed: 0,
      failed: 0,
      sourceIds,
      failures: [],
    }
  }

  if (input.waitForCompletion) {
    const failures: Array<{ sourceId: string; error: string }> = []

    for (const source of sources) {
      try {
        await processKnowledgeSource({
          sourceId: source.id,
          userId: input.userId ?? source.createdById,
        })
      } catch (error) {
        failures.push({
          sourceId: source.id,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    return {
      dryRun: false,
      waitForCompletion: true,
      staleBefore,
      scanned: sources.length,
      queued: sources.length,
      completed: sources.length - failures.length,
      failed: failures.length,
      sourceIds,
      failures,
    }
  }

  for (const source of sources) {
    void processKnowledgeSource({
      sourceId: source.id,
      userId: input.userId ?? source.createdById,
    }).catch((error) => {
      console.error('[EnterpriseLibrary] Recovery async processing failed:', source.id, error)
    })
  }

  return {
    dryRun: false,
    waitForCompletion: false,
    staleBefore,
    scanned: sources.length,
    queued: sources.length,
    completed: 0,
    failed: 0,
    sourceIds,
    failures: [],
  }
}
