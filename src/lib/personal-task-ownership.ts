type PersonalTaskOwnerInput = {
    creatorId?: string | null
    assigneeId?: string | null
    assignees?: Array<{
        userId?: string | null
    }> | null
}

export function getPersonalTaskOwnerIds(input: PersonalTaskOwnerInput): string[] {
    return Array.from(new Set(
        [
            input.creatorId,
            input.assigneeId,
            ...(input.assignees ?? []).map((assignee) => assignee.userId ?? null),
        ].filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    ))
}
