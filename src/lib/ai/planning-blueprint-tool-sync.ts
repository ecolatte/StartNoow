import {
    mergePlanningBlueprint,
    type PlanningBlueprint,
    type PlanningBlueprintPhase,
} from '@/stores/planning-session-store'

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as JsonRecord
        : null
}

export function normalizePlanningToolArgs(value: unknown): JsonRecord | undefined {
    const record = asRecord(value)
    if (record) {
        return record
    }

    if (typeof value !== 'string') {
        return undefined
    }

    const trimmed = value.trim()
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
        return undefined
    }

    try {
        return asRecord(JSON.parse(trimmed)) ?? undefined
    } catch {
        return undefined
    }
}

function hasBlueprintTasks(blueprint: PlanningBlueprint | null | undefined): boolean {
    return (blueprint?.phases ?? []).some((phase) => (phase.tasks ?? []).length > 0)
}

function isEmptyBlueprint(blueprint: PlanningBlueprint | null | undefined): boolean {
    return !blueprint || (blueprint.phases ?? []).length === 0 || !hasBlueprintTasks(blueprint)
}

export function shouldApplyPlanningBlueprintUpdate(
    nextBlueprint: PlanningBlueprint | null | undefined,
    currentBlueprint: PlanningBlueprint | null | undefined
): nextBlueprint is PlanningBlueprint {
    if (!nextBlueprint) {
        return false
    }

    return !(isEmptyBlueprint(nextBlueprint) && !isEmptyBlueprint(currentBlueprint))
}

export function extractPlanningBlueprintFromToolPayload(
    args: JsonRecord | undefined,
    result: unknown
): PlanningBlueprint | null {
    args = normalizePlanningToolArgs(args)
    const resultRecord = asRecord(result)
    const resultData = asRecord(resultRecord?.data)
    const argBlueprint = asRecord(args?.blueprint)
    if (argBlueprint) {
        return argBlueprint as PlanningBlueprint
    }

    const resultBlueprint = asRecord(resultData?.blueprint) || asRecord(resultRecord?.blueprint)
    if (resultBlueprint) {
        return resultBlueprint as PlanningBlueprint
    }

    const artifactBlueprint = asRecord(args?.data)
    if (args?.type === 'project_blueprint' && artifactBlueprint) {
        return artifactBlueprint as PlanningBlueprint
    }

    return null
}

export function buildPlanningBlueprintFromStructureToolArgs(
    args: JsonRecord | undefined,
    currentBlueprint: PlanningBlueprint | null
): PlanningBlueprint | null {
    args = normalizePlanningToolArgs(args)
    if (!args) {
        return null
    }

    const explicitBlueprint = asRecord(args.blueprint) as PlanningBlueprint | null
    const phases = Array.isArray(args.phases)
        ? args.phases as PlanningBlueprintPhase[]
        : null

    if (phases) {
        return mergePlanningBlueprint(explicitBlueprint ?? currentBlueprint, { phases })
    }

    return explicitBlueprint
}

export function buildPlanningBlueprintFromInfoToolArgs(
    args: JsonRecord | undefined,
    currentBlueprint: PlanningBlueprint | null
): PlanningBlueprint | null {
    args = normalizePlanningToolArgs(args)
    if (!args) {
        return null
    }

    const explicitBlueprint = asRecord(args.blueprint) as PlanningBlueprint | null
    const patch: Partial<PlanningBlueprint> = {}
    const updates = asRecord(args.updates)
    if (updates) {
        for (const [key, value] of Object.entries(updates)) {
            if (value !== undefined) {
                patch[key as keyof PlanningBlueprint] = value as never
            }
        }
    }

    if (typeof args.field === 'string' && 'value' in args) {
        patch[args.field as keyof PlanningBlueprint] = args.value as never
    }

    if (Object.keys(patch).length > 0) {
        return mergePlanningBlueprint(explicitBlueprint ?? currentBlueprint, patch)
    }

    return explicitBlueprint
}
