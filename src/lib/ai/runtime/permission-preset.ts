export const PERMISSION_PRESET_VALUES = ['ALL_OPEN', 'RECOMMENDED', 'CONSERVATIVE'] as const

export type PermissionPreset = (typeof PERMISSION_PRESET_VALUES)[number]

export const DEFAULT_PERMISSION_PRESET: PermissionPreset = 'RECOMMENDED'

export function isPermissionPreset(value: string | null | undefined): value is PermissionPreset {
    return PERMISSION_PRESET_VALUES.includes(value as PermissionPreset)
}

export function normalizePermissionPreset(permissionPreset?: string | null): {
    preset: PermissionPreset
    reasonCode?: string | null
    summary: string
} {
    switch (permissionPreset) {
        case null:
        case undefined:
        case '':
            return {
                preset: DEFAULT_PERMISSION_PRESET,
                summary: 'Runtime guardian applied default recommended guardrails.',
            }
        case 'ALL_OPEN':
        case 'OPEN':
            return {
                preset: 'ALL_OPEN',
                summary: 'Runtime guardian applied open execution capabilities.',
            }
        case 'RECOMMENDED':
            return {
                preset: 'RECOMMENDED',
                summary: 'Runtime guardian applied recommended execution guardrails.',
            }
        case 'CONSERVATIVE':
        case 'STRICT':
            return {
                preset: 'CONSERVATIVE',
                summary: 'Runtime guardian applied conservative execution guardrails.',
            }
        default:
            return {
                preset: 'CONSERVATIVE',
                reasonCode: 'UNKNOWN_PERMISSION_PRESET_FALLBACK',
                summary: `Unknown permission preset "${permissionPreset}" fell back to conservative guardrails.`,
            }
    }
}

export function resolveEffectivePermissionPreset(
    taskPreset?: string | null,
    runtimeProfilePreset?: string | null
): PermissionPreset {
    if (isPermissionPreset(taskPreset)) {
        return taskPreset
    }

    if (isPermissionPreset(runtimeProfilePreset)) {
        return runtimeProfilePreset
    }

    return DEFAULT_PERMISSION_PRESET
}
