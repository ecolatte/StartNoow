import type { MentionEntity } from '@/lib/ai/mentions'

export interface ChatAgentIdentity {
    agentId?: string
    agentName?: string
    agentIcon?: string
    showAgentIdentity?: boolean
}

type ActiveRolePayload = {
    id?: string | null
    name?: string | null
    displayName?: string | null
    avatar?: string | null
}

const ROLE_ALIAS_MAP: Record<string, string[]> = {
    'project-manager': [
        'project-manager',
        'projectmanager',
        'project',
        'ai_pm',
        'aipm',
        '项目经理',
        '陆行舟',
        'sophia',
    ],
    'operations-specialist': [
        'operations-specialist',
        'operationsspecialist',
        'operations',
        'ai_ops',
        'aiops',
        '运营专员',
        '运营专家',
        '夏知微',
        'emma',
    ],
    'legal-advisor': [
        'legal-advisor',
        'legaladvisor',
        'legal',
        'ai_legal',
        'ailegal',
        '法务顾问',
        '法务总监',
        '法务专家',
        '顾书言',
        'michael',
    ],
    'ai-rd-engineer': [
        'ai-rd-engineer',
        'airdengineer',
        'ai_rd_engineer',
        'tech-architect',
        'techarchitect',
        '研发工程师',
        'ai研发工程师',
        '技术架构师',
        '沈砚之',
        'david',
    ],
}

function normalizeRoleKey(value: string | null | undefined): string | null {
    if (!value) {
        return null
    }

    const normalized = value
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, '')

    return normalized.length > 0 ? normalized : null
}

export function getMentionedAiMemberIdentity(
    mentionedEntities: MentionEntity[] | undefined
): ChatAgentIdentity | null {
    const aiMember = mentionedEntities?.find(entity => entity.type === 'agent')
    if (!aiMember) {
        return null
    }

    return createAiInterventionIdentity(aiMember.id, aiMember.name)
}

export function createAiInterventionIdentity(aiEmployeeId: string, aiEmployeeName: string): ChatAgentIdentity {
    return {
        agentId: aiEmployeeId,
        agentName: aiEmployeeName,
        agentIcon: '🤖',
        showAgentIdentity: true,
    }
}

export function resolveAiMemberRoleId(
    aiMember: Pick<MentionEntity, 'id' | 'name' | 'metadata'> | null | undefined
): string | null {
    if (!aiMember) {
        return null
    }

    const candidates = [
        aiMember.id,
        aiMember.name,
        typeof aiMember.metadata?.roleId === 'string' ? aiMember.metadata.roleId : null,
        typeof aiMember.metadata?.code === 'string' ? aiMember.metadata.code : null,
        typeof aiMember.metadata?.roleTitle === 'string' ? aiMember.metadata.roleTitle : null,
    ]
        .map(normalizeRoleKey)
        .filter((value): value is string => Boolean(value))

    for (const candidate of candidates) {
        for (const [roleId, aliases] of Object.entries(ROLE_ALIAS_MAP)) {
            if (aliases.some((alias) => normalizeRoleKey(alias) === candidate)) {
                return roleId
            }
        }
    }

    return null
}

export function getActiveRoleIdentity(activeRole: ActiveRolePayload | null | undefined): ChatAgentIdentity | null {
    if (!activeRole) {
        return null
    }

    const agentName = activeRole.displayName?.trim()
        || activeRole.name?.trim()
        || undefined

    if (!agentName && !activeRole.id) {
        return null
    }

    return {
        agentId: activeRole.id || undefined,
        agentName,
        agentIcon: activeRole.avatar?.trim() || '🤖',
        showAgentIdentity: true,
    }
}

export function preferChatAgentIdentity(
    primary: ChatAgentIdentity | null | undefined,
    fallback: ChatAgentIdentity | null | undefined
): ChatAgentIdentity | null {
    return primary ?? fallback ?? null
}
