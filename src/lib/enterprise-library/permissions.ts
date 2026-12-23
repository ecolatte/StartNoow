import { prisma } from '@/lib/prisma'
import { checkProjectPermission, checkWorkspacePermission } from '@/lib/permissions/permission'
import {
  canAgentAccessEnterpriseLibrarySource,
  normalizeEnterpriseLibraryAgentType,
  normalizeEnterpriseLibraryAgentTypes,
} from './agent-access'
import type { EnterpriseLibraryPermissions } from './types'

export async function getEnterpriseLibraryPermissions(
  userId: string | undefined,
  workspaceId: string
): Promise<EnterpriseLibraryPermissions> {
  if (!userId) {
    return {
      canCreate: false,
      canRead: false,
      canUpdate: false,
      canDelete: false,
      canManage: false,
    }
  }

  const [canCreate, canRead, canUpdate, canDelete, canManage] = await Promise.all([
    checkWorkspacePermission(userId, workspaceId, 'ENTERPRISE_LIBRARY', 'CREATE'),
    checkWorkspacePermission(userId, workspaceId, 'ENTERPRISE_LIBRARY', 'READ'),
    checkWorkspacePermission(userId, workspaceId, 'ENTERPRISE_LIBRARY', 'UPDATE'),
    checkWorkspacePermission(userId, workspaceId, 'ENTERPRISE_LIBRARY', 'DELETE'),
    checkWorkspacePermission(userId, workspaceId, 'ENTERPRISE_LIBRARY', 'MANAGE'),
  ])

  return { canCreate, canRead, canUpdate, canDelete, canManage }
}

export async function assertEnterpriseLibraryPermission(
  userId: string,
  workspaceId: string,
  action: 'CREATE' | 'READ' | 'UPDATE' | 'DELETE' | 'MANAGE'
): Promise<void> {
  const allowed = await checkWorkspacePermission(userId, workspaceId, 'ENTERPRISE_LIBRARY', action)
  if (!allowed) {
    throw new Error('你没有权限访问企业资料库')
  }
}

export async function assertProjectAccessIfProvided(
  userId: string,
  projectId?: string | null,
  expectedWorkspaceId?: string
): Promise<void> {
  if (!projectId) return

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, workspaceId: true },
  })

  if (!project) {
    throw new Error('项目不存在')
  }

  if (expectedWorkspaceId && project.workspaceId !== expectedWorkspaceId) {
    throw new Error('项目不属于当前工作空间')
  }

  const allowed = await checkProjectPermission(userId, projectId, 'PROJECT', 'READ')
  if (!allowed) {
    throw new Error('你没有权限关联该项目')
  }
}

export async function canAgentAccessSource(input: {
  agentType: string
  sensitivityLevel: string
  allowedAgentTypes: string[]
  deniedAgentTypes: string[]
  usageContext?: 'internal' | 'external_response'
  canUseForExternalResponse?: boolean
  requireHumanApproval?: boolean
}): Promise<boolean> {
  return canAgentAccessEnterpriseLibrarySource(input)
}

export function normalizeEnterpriseLibraryAgent(value: string | null | undefined): string | null {
  return normalizeEnterpriseLibraryAgentType(value)
}

export function normalizeEnterpriseLibraryAgentList(values?: string[]): string[] {
  return normalizeEnterpriseLibraryAgentTypes(values)
}
