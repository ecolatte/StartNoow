import type { MentionEntity } from '@/lib/ai/mentions'

export type OperationSurface =
  | 'dashboard'
  | 'my-tasks'
  | 'task-detail'
  | 'project'
  | 'projects'
  | 'doc'
  | 'docs'
  | 'enterprise-library'
  | 'clients'
  | 'weekly-plan'
  | 'notifications'
  | 'new-project'

export type ScopeEntityType = 'workspace' | 'project' | 'document' | 'task' | 'client' | 'phase'

export interface OperationScopeEntity {
  type: ScopeEntityType
  id: string
  name?: string
}

export interface OperationScope {
  workspaceId: string
  surface: OperationSurface
  fullPath: string
  subView?: string
  rootEntity?: OperationScopeEntity
  focusedEntity?: OperationScopeEntity
  surfaceState?: Record<string, unknown>
  revision: number
}

export type OperationScopeInput = Omit<OperationScope, 'revision'>

export function buildFullPath(
  pathname: string,
  searchParams?: URLSearchParams | { toString(): string } | Record<string, string | undefined | null>
): string {
  if (!searchParams) return pathname

  if (searchParams instanceof URLSearchParams || hasToString(searchParams)) {
    const query = searchParams.toString()
    return query ? `${pathname}?${query}` : pathname
  }

  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === 'string' && value.length > 0) {
      params.set(key, value)
    }
  }
  const query = params.toString()
  return query ? `${pathname}?${query}` : pathname
}

function hasToString(value: unknown): value is { toString(): string } {
  return !!value && typeof value === 'object' && typeof (value as { toString?: unknown }).toString === 'function'
}

export function inferOperationSurface(
  pathname: string,
  queryParams?: Record<string, string | undefined>
): OperationSurface {
  const view = queryParams?.view

  if (pathname === '/dashboard' || pathname === '/dashboard/') {
    switch (view) {
      case 'my-tasks':
        return 'my-tasks'
      case 'task-detail':
        return 'task-detail'
      case 'project':
        return 'project'
      case 'projects':
        return 'projects'
      case 'doc':
        return 'doc'
      case 'docs':
        return 'docs'
      case 'enterprise-library':
        return 'enterprise-library'
      case 'clients':
        return 'clients'
      case 'weekly-plan':
        return 'weekly-plan'
      case 'notifications':
        return 'notifications'
      case 'new-project':
        return 'new-project'
      default:
        return 'my-tasks'
    }
  }

  return 'dashboard'
}

export function operationSurfaceToPageType(surface: OperationSurface) {
  switch (surface) {
    case 'project':
    case 'new-project':
      return 'project_detail' as const
    case 'projects':
      return 'project_list' as const
    case 'task-detail':
      return 'task_detail' as const
    case 'doc':
    case 'docs':
      return 'document' as const
    case 'enterprise-library':
      return 'enterprise-library' as const
    case 'clients':
      return 'clients' as const
    case 'notifications':
      return 'notifications' as const
    default:
      return 'dashboard' as const
  }
}

export function getScopeEntity(
  scope: OperationScope | null | undefined,
  type: ScopeEntityType
): OperationScopeEntity | undefined {
  if (!scope) return undefined
  if (scope.focusedEntity?.type === type) return scope.focusedEntity
  if (scope.rootEntity?.type === type) return scope.rootEntity
  return undefined
}

export function getScopeProjectId(scope: OperationScope | null | undefined): string | undefined {
  return getScopeEntity(scope, 'project')?.id
}

export function getScopeDocumentId(scope: OperationScope | null | undefined): string | undefined {
  return getScopeEntity(scope, 'document')?.id
}

export function getScopeTaskId(scope: OperationScope | null | undefined): string | undefined {
  return getScopeEntity(scope, 'task')?.id
}

export function hasSameScopeRoot(
  left: OperationScope | null | undefined,
  right: OperationScope | null | undefined
): boolean {
  if (!left || !right) return false
  return (
    left.surface === right.surface &&
    left.rootEntity?.type === right.rootEntity?.type &&
    left.rootEntity?.id === right.rootEntity?.id
  )
}

export function getMentionEntityType(entity: MentionEntity): ScopeEntityType | undefined {
  switch (entity.type) {
    case 'project':
      return 'project'
    case 'document':
      return 'document'
    case 'task':
      return 'task'
    case 'client':
      return 'client'
    default:
      return undefined
  }
}
