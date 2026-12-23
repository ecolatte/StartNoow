import { isSettingsTabAvailable } from '@/lib/optional-features'

export type CanonicalSettingsTab =
    | 'general'
    | 'notifications'
    | 'orders'
    | 'data'
    | 'account'
    | 'ai_basic_settings'
    | 'ai_mcp'
    | 'ai_members'
    | 'ai_skills'
    | 'weekly_plan'
    | 'workspace'
    | 'team_members'
    | 'navigation'
    | 'help'
    | 'about'

export type SettingsTab = CanonicalSettingsTab | 'startnoow_ai'

export const VALID_TABS: CanonicalSettingsTab[] = [
    'general',
    'notifications',
    'orders',
    'data',
    'account',
    'ai_basic_settings',
    'ai_mcp',
    'ai_members',
    'ai_skills',
    'weekly_plan',
    'workspace',
    'team_members',
    'navigation',
    'help',
    'about',
]

export function normalizeSettingsTab(tab: string | null | undefined): CanonicalSettingsTab | null {
    if (!tab || !isSettingsTabAvailable(tab)) {
        return null
    }

    if (tab === 'startnoow_ai') {
        return 'ai_basic_settings'
    }

    return VALID_TABS.includes(tab as CanonicalSettingsTab) ? tab as CanonicalSettingsTab : null
}
