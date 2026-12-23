export const AI_MEMBER_KEY_PREFIX = 'ai:'

export type AssignableMemberKind = 'human' | 'ai'

export interface WorkspaceAssignableHumanRecord {
    memberType: 'human'
    role: string
    joinedAt: Date | null
    user: {
        id: string
        name: string | null
        email: string | null
        avatarUrl: string | null
    }
}

export interface WorkspaceAssignableAiRecord {
    memberType: 'ai'
    role: 'AI_MEMBER'
    joinedAt: Date | null
    aiEmployee: {
        id: string
        code: string
        name: string
        roleTitle: string | null
        description: string | null
    }
}

export type WorkspaceAssignableMemberRecord =
    | WorkspaceAssignableHumanRecord
    | WorkspaceAssignableAiRecord

export interface AssignableMemberOption {
    id: string
    name: string | null
    email: string
    avatarUrl: string | null
    memberType: AssignableMemberKind
    subtitle?: string | null
}

export function createAiMemberKey(aiEmployeeId: string): string {
    return `${AI_MEMBER_KEY_PREFIX}${aiEmployeeId}`
}

export function isAiMemberKey(value: string | null | undefined): boolean {
    return Boolean(value && value.startsWith(AI_MEMBER_KEY_PREFIX))
}

export function parseAssignableMemberKey(value: string | null | undefined):
    | { memberType: 'human'; userId: string }
    | { memberType: 'ai'; aiEmployeeId: string }
    | null {
    if (!value) {
        return null
    }

    if (isAiMemberKey(value)) {
        const aiEmployeeId = value.slice(AI_MEMBER_KEY_PREFIX.length)
        return aiEmployeeId
            ? { memberType: 'ai', aiEmployeeId }
            : null
    }

    return { memberType: 'human', userId: value }
}

export function getAssignedMemberKey(
    assigneeId: string | null | undefined,
    assignedAiEmployeeId: string | null | undefined
): string | null {
    if (assignedAiEmployeeId) {
        return createAiMemberKey(assignedAiEmployeeId)
    }

    return assigneeId ?? null
}

export function mapWorkspaceAssignableMemberToOption(
    member: WorkspaceAssignableMemberRecord
): AssignableMemberOption {
    if (member.memberType === 'ai') {
        return {
            id: createAiMemberKey(member.aiEmployee.id),
            name: member.aiEmployee.name,
            email: '',
            avatarUrl: null,
            memberType: 'ai',
            subtitle: member.aiEmployee.roleTitle ?? '智能成员',
        }
    }

    return {
        id: member.user.id,
        name: member.user.name,
        email: member.user.email ?? '',
        avatarUrl: member.user.avatarUrl,
        memberType: 'human',
        subtitle: member.user.email,
    }
}

export function findAssignedMember<T extends { id: string }>(
    members: T[],
    assignment: {
        assigneeId?: string | null
        assignedAiEmployeeId?: string | null
    }
): T | null {
    const memberKey = getAssignedMemberKey(
        assignment.assigneeId,
        assignment.assignedAiEmployeeId
    )

    if (!memberKey) {
        return null
    }

    return members.find(member => member.id === memberKey) ?? null
}
