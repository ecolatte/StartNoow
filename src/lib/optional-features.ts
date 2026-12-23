// Set at build time so the server and browser use the same StartNoow feature policy.
export const optionalFeaturesEnabled =
    process.env.NEXT_PUBLIC_STARTNOOW_DISABLE_OPTIONAL_FEATURES !== '1'

const retiredSettingsTabs = new Set(['ai_members', 'ai_skills', 'ai_mcp'])

export function isSettingsTabAvailable(tab: string): boolean {
    return optionalFeaturesEnabled || !retiredSettingsTabs.has(tab)
}

export function isDashboardViewAvailable(view: string): boolean {
    return optionalFeaturesEnabled || (view !== 'clients' && view !== 'ai-execution')
}
