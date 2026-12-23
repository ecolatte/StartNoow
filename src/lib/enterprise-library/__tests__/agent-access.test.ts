import { describe, expect, it } from 'vitest'
import {
  canAgentAccessEnterpriseLibrarySource,
  normalizeEnterpriseLibraryAgentType,
  normalizeEnterpriseLibraryAgentTypes,
  resolveEnterpriseLibraryAgentType,
} from '../agent-access'

describe('enterprise library agent access', () => {
  it('normalizes legacy role identifiers to canonical agent types', () => {
    expect(normalizeEnterpriseLibraryAgentType('project-manager')).toBe('project_manager')
    expect(normalizeEnterpriseLibraryAgentType('finance-analyst')).toBe('finance')
    expect(normalizeEnterpriseLibraryAgentType('legal-advisor')).toBe('legal_expert')
    expect(resolveEnterpriseLibraryAgentType('unknown', 'AI_PM')).toBe('project_manager')
  })

  it('deduplicates normalized agent lists', () => {
    expect(normalizeEnterpriseLibraryAgentTypes(['project-manager', 'project_manager', '财务'])).toEqual([
      'project_manager',
      'finance',
    ])
  })

  it('blocks restricted or denied enterprise library access', () => {
    expect(
      canAgentAccessEnterpriseLibrarySource({
        agentType: 'finance-analyst',
        sensitivityLevel: 'RESTRICTED',
        allowedAgentTypes: ['finance'],
        deniedAgentTypes: [],
      })
    ).toBe(false)

    expect(
      canAgentAccessEnterpriseLibrarySource({
        agentType: 'finance-analyst',
        sensitivityLevel: 'INTERNAL',
        allowedAgentTypes: ['finance'],
        deniedAgentTypes: ['finance'],
      })
    ).toBe(false)
  })

  it('requires explicit external-response approval for external use', () => {
    expect(
      canAgentAccessEnterpriseLibrarySource({
        agentType: 'sales',
        sensitivityLevel: 'PUBLIC',
        allowedAgentTypes: ['sales'],
        deniedAgentTypes: [],
        usageContext: 'external_response',
        canUseForExternalResponse: false,
        requireHumanApproval: false,
      })
    ).toBe(false)

    expect(
      canAgentAccessEnterpriseLibrarySource({
        agentType: 'sales',
        sensitivityLevel: 'PUBLIC',
        allowedAgentTypes: ['sales'],
        deniedAgentTypes: [],
        usageContext: 'external_response',
        canUseForExternalResponse: true,
        requireHumanApproval: true,
      })
    ).toBe(false)

    expect(
      canAgentAccessEnterpriseLibrarySource({
        agentType: 'sales',
        sensitivityLevel: 'PUBLIC',
        allowedAgentTypes: ['sales'],
        deniedAgentTypes: [],
        usageContext: 'external_response',
        canUseForExternalResponse: true,
        requireHumanApproval: false,
      })
    ).toBe(true)
  })
})
