'use server'

import { auth } from '@/auth'
import { getAllProjects } from '@/app/actions/project'
import { getEnterpriseLibraryActivities } from '@/lib/enterprise-library/activity'
import { assertEnterpriseLibraryPermission } from '@/lib/enterprise-library/permissions'
import {
  archiveEnterpriseLibrarySource as archiveSource,
  createEnterpriseLibrarySourceFromUpload,
  deleteEnterpriseLibrarySource as deleteSource,
  generateEnterpriseAssetCandidates,
  getEnterpriseLibrarySourceDetail as getSourceDetail,
  getEnterpriseLibraryUserPermissions,
  listEnterpriseLibrarySources as listSources,
  retryEnterpriseLibraryParsing as retryParsing,
  updateEnterpriseAssetCandidateStatus,
  updateEnterpriseLibrarySource as updateSource,
} from '@/lib/enterprise-library/service'
import type {
  EnterpriseLibraryListFilters,
  EnterpriseLibraryMetadataInput,
  EnterpriseLibraryUploadInput,
} from '@/lib/enterprise-library/types'

async function requireUserId(): Promise<string | null> {
  const session = await auth()
  return session?.user?.id ?? null
}

export async function getEnterpriseLibraryPermissions(workspaceId: string) {
  const userId = await requireUserId()
  return getEnterpriseLibraryUserPermissions(userId ?? undefined, workspaceId)
}

export async function listEnterpriseLibraryProjectsAction(workspaceId: string) {
  const userId = await requireUserId()
  if (!userId) return []

  const permissions = await getEnterpriseLibraryUserPermissions(userId, workspaceId)
  if (!permissions.canRead) return []

  return getAllProjects(workspaceId)
}

export async function listEnterpriseLibrarySourcesAction(
  workspaceId: string,
  filters?: EnterpriseLibraryListFilters
) {
  const userId = await requireUserId()
  if (!userId) return []
  return listSources({ userId, workspaceId, filters })
}

export async function getEnterpriseLibrarySourceDetailAction(
  workspaceId: string,
  sourceId: string
) {
  const userId = await requireUserId()
  if (!userId) return null
  return getSourceDetail({ userId, workspaceId, sourceId })
}

export async function getEnterpriseLibraryActivitiesAction(
  workspaceId: string,
  sourceId?: string,
  options?: { limit?: number; offset?: number }
) {
  const userId = await requireUserId()
  if (!userId) {
    return { success: false, activities: [], total: 0 }
  }

  try {
    await assertEnterpriseLibraryPermission(userId, workspaceId, 'READ')
    return getEnterpriseLibraryActivities({
      userId,
      workspaceId,
      sourceId,
      limit: options?.limit,
      offset: options?.offset,
    })
  } catch (error) {
    console.error('[EnterpriseLibrary] Failed to load activities:', error)
    return { success: false, activities: [], total: 0 }
  }
}

export async function updateEnterpriseLibrarySourceAction(
  workspaceId: string,
  sourceId: string,
  data: EnterpriseLibraryMetadataInput
) {
  const userId = await requireUserId()
  if (!userId) {
    return { success: false, message: '请先登录' }
  }
  return updateSource({ userId, workspaceId, sourceId, data })
}

export async function archiveEnterpriseLibrarySourceAction(
  workspaceId: string,
  sourceId: string
) {
  const userId = await requireUserId()
  if (!userId) {
    return { success: false, message: '请先登录' }
  }
  return archiveSource({ userId, workspaceId, sourceId })
}

export async function deleteEnterpriseLibrarySourceAction(
  workspaceId: string,
  sourceId: string
) {
  const userId = await requireUserId()
  if (!userId) {
    return { success: false, message: '请先登录' }
  }
  return deleteSource({ userId, workspaceId, sourceId })
}

export async function retryEnterpriseLibraryParsingAction(
  workspaceId: string,
  sourceId: string
) {
  const userId = await requireUserId()
  if (!userId) {
    return { success: false, message: '请先登录' }
  }
  return retryParsing({ userId, workspaceId, sourceId })
}

export async function generateEnterpriseAssetCandidatesAction(
  workspaceId: string,
  sourceId: string
) {
  const userId = await requireUserId()
  if (!userId) {
    return { success: false, message: '请先登录' }
  }
  return generateEnterpriseAssetCandidates({ userId, workspaceId, sourceId })
}

export async function updateEnterpriseAssetCandidateStatusAction(
  workspaceId: string,
  candidateId: string,
  status: 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW'
) {
  const userId = await requireUserId()
  if (!userId) {
    return { success: false, message: '请先登录' }
  }
  return updateEnterpriseAssetCandidateStatus({ userId, workspaceId, candidateId, status })
}

export async function uploadEnterpriseLibrarySourceAction(
  formData: FormData
) {
  const userId = await requireUserId()
  if (!userId) {
    return { success: false, message: '请先登录' }
  }

  const file = formData.get('file')
  if (!(file instanceof File)) {
    return { success: false, message: '请选择文件' }
  }

  const workspaceId = String(formData.get('workspaceId') ?? '')
  if (!workspaceId) {
    return { success: false, message: '缺少工作空间' }
  }

  const projectId = String(formData.get('projectId') ?? '') || undefined
  const title = String(formData.get('title') ?? '') || undefined
  const description = String(formData.get('description') ?? '') || undefined
  const sourceType = String(formData.get('sourceType') ?? '') || undefined
  const sensitivityLevel = String(formData.get('sensitivityLevel') ?? '') || undefined
  const tagsRaw = String(formData.get('tags') ?? '')
  const tags = tagsRaw
    ? tagsRaw.split(',').map((tag) => tag.trim()).filter(Boolean)
    : undefined

  return createEnterpriseLibrarySourceFromUpload({
    userId,
    file,
    metadata: {
      workspaceId,
      projectId: projectId || null,
      title,
      description,
      sourceType: sourceType as EnterpriseLibraryUploadInput['sourceType'],
      sensitivityLevel: sensitivityLevel as EnterpriseLibraryUploadInput['sensitivityLevel'],
      tags,
    },
  })
}
