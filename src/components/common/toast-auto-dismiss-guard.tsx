"use client"

import * as React from "react"
import { toast, useSonner } from "sonner"
import { DEFAULT_TOAST_DURATION_MS } from "@/lib/toast"

const AUTO_DISMISS_BUFFER_MS = 250

export function ToastAutoDismissGuard() {
    const { toasts } = useSonner()

    React.useEffect(() => {
        const timers = toasts
            .filter((item) => {
                if (item.type === "loading" || item.promise) return false
                return item.duration !== Infinity
            })
            .map((item) => {
                const duration = item.duration ?? DEFAULT_TOAST_DURATION_MS

                return window.setTimeout(() => {
                    toast.dismiss(item.id)
                }, duration + AUTO_DISMISS_BUFFER_MS)
            })

        return () => {
            timers.forEach(window.clearTimeout)
        }
    }, [toasts])

    return null
}
