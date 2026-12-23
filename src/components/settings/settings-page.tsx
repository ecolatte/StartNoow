'use client'

import { SettingsDialog } from './settings-dialog'
import type { SettingsTab } from './tabs'

interface SettingsPageProps {
    defaultTab?: SettingsTab
}

export function SettingsPage({ defaultTab = 'account' }: SettingsPageProps) {
    return (
        <div className="h-full overflow-hidden">
            <SettingsDialog
                open
                onOpenChange={() => undefined}
                defaultTab={defaultTab}
                presentation="page"
            />
        </div>
    )
}
