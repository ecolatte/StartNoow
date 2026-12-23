'use client'

import * as React from "react"
import { useSession } from "next-auth/react"
import { AppShell } from "./app-shell"
import { RealtimeProvider } from "@/components/providers/realtime-provider"
import { AiChatProvider } from "@/contexts/ai-chat-context"
import { markStartup, scheduleAfterFirstPaint } from "@/lib/startup-performance"

export function AppShellWrapper({ children }: { children: React.ReactNode }) {
    const { data: session } = useSession()
    const userId = session?.user?.id
    const [realtimeReady, setRealtimeReady] = React.useState(false)

    React.useEffect(() => {
        markStartup('app-shell:mounted')
    }, [])

    React.useEffect(() => {
        if (!userId) return

        return scheduleAfterFirstPaint(() => {
            markStartup('realtime:provider:ready')
            setRealtimeReady(true)
        }, { delayMs: 1200, timeoutMs: 4000 })
    }, [userId])

    return (
        <RealtimeProvider userId={userId} enabled={realtimeReady}>
            <AiChatProvider>
                <AppShell>{children}</AppShell>
            </AiChatProvider>
        </RealtimeProvider>
    )
}
