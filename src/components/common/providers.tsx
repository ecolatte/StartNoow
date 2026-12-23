"use client"

import * as React from "react"
import { SessionProvider } from "next-auth/react"
import { ThemeProvider } from "./theme-provider"
import { LanguageProvider } from "@/components/marketing/language-provider"
import { DEFAULT_TOAST_DURATION_MS } from "@/lib/toast"
import { ToastAutoDismissGuard } from "@/components/common/toast-auto-dismiss-guard"

import { Toaster } from "sonner"

export function Providers({ children }: { children: React.ReactNode }) {
    return (
        <SessionProvider>
            <LanguageProvider>
                <ThemeProvider
                    attribute="class"
                    defaultTheme="system"
                    enableSystem
                    disableTransitionOnChange
                >
                    {children}
                    <Toaster position="top-center" richColors duration={DEFAULT_TOAST_DURATION_MS} />
                    <ToastAutoDismissGuard />
                </ThemeProvider>
            </LanguageProvider>
        </SessionProvider>
    )
}
