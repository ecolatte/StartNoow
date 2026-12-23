import type { OperationScope, OperationSurface, ScopeEntityType } from '@/lib/ai/operation-scope'

export interface ContextBoundaryResult {
  shouldInterruptSkill: boolean
  reason: string
  newContextType?: 'task' | 'project' | 'document' | 'general'
  isRelatedSwitch?: boolean
}

export interface PageChangeInfo {
  scopeChanged: boolean
  currentScope?: OperationScope
  previousScope?: OperationScope
}

type RelevantSurface = OperationSurface

const SKILL_SURFACE_RELEVANCE: Record<string, {
  relevant: RelevantSurface[]
  irrelevant: RelevantSurface[]
  checkRootEntity?: boolean
}> = {
  'project-manager': {
    relevant: ['project', 'projects'],
    irrelevant: ['task-detail', 'doc', 'docs'],
    checkRootEntity: true,
  },
  'doc-assistant': {
    relevant: ['doc', 'docs'],
    irrelevant: ['task-detail', 'project', 'projects'],
    checkRootEntity: true,
  },
  'doc-coauthor': {
    relevant: ['doc', 'docs'],
    irrelevant: ['task-detail', 'project', 'projects'],
    checkRootEntity: true,
  },
  'doc-polisher': {
    relevant: ['doc', 'docs'],
    irrelevant: ['task-detail', 'project', 'projects'],
    checkRootEntity: true,
  },
  'doc-editor': {
    relevant: ['doc', 'docs'],
    irrelevant: ['task-detail', 'project', 'projects'],
    checkRootEntity: true,
  },
  'contract-reviewer': {
    relevant: ['doc', 'docs'],
    irrelevant: ['task-detail', 'project', 'projects'],
    checkRootEntity: true,
  },
  'deep-researcher': {
    relevant: ['dashboard', 'project', 'projects', 'doc', 'docs', 'clients', 'my-tasks', 'notifications'],
    irrelevant: [],
  },
  'daily-scheduler': {
    relevant: ['my-tasks', 'task-detail', 'dashboard', 'weekly-plan', 'project'],
    irrelevant: ['doc', 'docs'],
  },
  'cycle-planner': {
    relevant: ['weekly-plan', 'my-tasks', 'task-detail', 'project'],
    irrelevant: ['doc', 'docs'],
  },
}

function normalizeSkillSurfaceKey(skillId: string): string {
  return skillId.replace(/_/g, '-')
}

function mapScopeEntityType(type: ScopeEntityType | undefined): 'task' | 'project' | 'document' | 'general' {
  switch (type) {
    case 'task':
      return 'task'
    case 'project':
      return 'project'
    case 'document':
      return 'document'
    default:
      return 'general'
  }
}

export function checkContextBoundary(
  skillId: string | undefined,
  currentScope: OperationScope | undefined,
  previousScope: OperationScope | undefined
): ContextBoundaryResult {
  if (!skillId) {
    return {
      shouldInterruptSkill: false,
      reason: 'No active skill to interrupt',
    }
  }

  if (!currentScope || !previousScope) {
    return {
      shouldInterruptSkill: false,
      reason: 'Missing scope information',
    }
  }

  const relevance = SKILL_SURFACE_RELEVANCE[normalizeSkillSurfaceKey(skillId)]
  if (!relevance) {
    return {
      shouldInterruptSkill: false,
      reason: `Unknown skill "${skillId}", defaulting to no interrupt`,
    }
  }

  if (currentScope.surface === previousScope.surface &&
    currentScope.rootEntity?.type === previousScope.rootEntity?.type &&
    currentScope.rootEntity?.id === previousScope.rootEntity?.id) {
    return {
      shouldInterruptSkill: false,
      reason: 'Same root scope; only subview/focus changed',
      isRelatedSwitch: true,
    }
  }

  if (relevance.irrelevant.includes(currentScope.surface)) {
    return {
      shouldInterruptSkill: true,
      reason: `Scope switched to irrelevant surface: ${currentScope.surface}`,
      newContextType: mapScopeEntityType(currentScope.rootEntity?.type),
      isRelatedSwitch: false,
    }
  }

  if (relevance.relevant.includes(currentScope.surface)) {
    if (
      relevance.checkRootEntity &&
      currentScope.rootEntity?.type === previousScope.rootEntity?.type &&
      currentScope.rootEntity?.id !== previousScope.rootEntity?.id
    ) {
      return {
        shouldInterruptSkill: true,
        reason: `Root entity changed from ${previousScope.rootEntity?.id} to ${currentScope.rootEntity?.id}`,
        newContextType: mapScopeEntityType(currentScope.rootEntity?.type),
        isRelatedSwitch: false,
      }
    }

    return {
      shouldInterruptSkill: false,
      reason: `Related scope switch: ${previousScope.surface} -> ${currentScope.surface}`,
      isRelatedSwitch: true,
    }
  }

  if (currentScope.surface !== previousScope.surface) {
    return {
      shouldInterruptSkill: true,
      reason: `Surface changed significantly: ${previousScope.surface} -> ${currentScope.surface}`,
      newContextType: mapScopeEntityType(currentScope.rootEntity?.type),
      isRelatedSwitch: false,
    }
  }

  return {
    shouldInterruptSkill: false,
    reason: 'No significant scope change detected',
  }
}

export function needsBoundaryCheck(pageChangeInfo: PageChangeInfo): boolean {
  return pageChangeInfo.scopeChanged === true &&
    !!pageChangeInfo.currentScope &&
    !!pageChangeInfo.previousScope
}
