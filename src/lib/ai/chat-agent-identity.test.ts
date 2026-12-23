import { describe, expect, it } from 'vitest'

import {
    createAiInterventionIdentity,
    getActiveRoleIdentity,
    getMentionedAiMemberIdentity,
    preferChatAgentIdentity,
    resolveAiMemberRoleId,
} from './chat-agent-identity'

describe('chat agent identity', () => {
    it('extracts explicit ai member identity from mentions', () => {
        expect(getMentionedAiMemberIdentity([
            {
                id: 'ai_pm',
                type: 'agent',
                name: '陆行舟',
                metadata: {
                    roleTitle: 'AI项目经理',
                },
            },
        ])).toEqual({
            agentId: 'ai_pm',
            agentName: '陆行舟',
            agentIcon: '🤖',
            showAgentIdentity: true,
        })
    })

    it('creates intervention identity payloads for system-triggered ai requests', () => {
        expect(createAiInterventionIdentity('ai_pm', '陆行舟')).toEqual({
            agentId: 'ai_pm',
            agentName: '陆行舟',
            agentIcon: '🤖',
            showAgentIdentity: true,
        })
    })

    it('returns null when no ai member mention exists', () => {
        expect(getMentionedAiMemberIdentity([
            {
                id: 'project_1',
                type: 'project',
                name: 'Apollo',
            },
        ])).toBeNull()
    })

    it('resolves project manager role from ai member metadata', () => {
        expect(resolveAiMemberRoleId({
            id: 'ai_pm',
                name: '陆行舟',
            metadata: {
                roleTitle: '项目经理',
            },
        })).toBe('project-manager')
    })

    it('resolves built-in operations agent to operations-specialist', () => {
        expect(resolveAiMemberRoleId({
            id: 'operations',
            name: '运营专家',
            metadata: {},
        })).toBe('operations-specialist')
    })

    it('returns null when ai member cannot be mapped to a role', () => {
        expect(resolveAiMemberRoleId({
            id: 'custom-agent',
            name: '自定义成员',
            metadata: {},
        })).toBeNull()
    })

    it('converts active role payload to chat identity', () => {
        expect(getActiveRoleIdentity({
            id: 'project-manager',
            displayName: '陆行舟',
            avatar: '🗂️',
        })).toEqual({
            agentId: 'project-manager',
            agentName: '陆行舟',
            agentIcon: '🗂️',
            showAgentIdentity: true,
        })
    })

    it('prefers primary identity over fallback identity', () => {
        expect(preferChatAgentIdentity(
            {
                agentId: 'project-manager',
                agentName: '陆行舟',
                showAgentIdentity: true,
            },
            {
                agentId: 'ai_pm',
                agentName: '陆行舟',
                showAgentIdentity: true,
            }
        )).toEqual({
            agentId: 'project-manager',
            agentName: '陆行舟',
            showAgentIdentity: true,
        })
    })
})
