"use client"

import { toast, type ExternalToast } from "sonner"
import { DEFAULT_TOAST_DURATION_MS } from "@/lib/toast"

type ToastFn = typeof toast.success

function autoDismiss(
    showToast: ToastFn,
    message: Parameters<ToastFn>[0],
    options?: ExternalToast
) {
    const duration = options?.duration ?? DEFAULT_TOAST_DURATION_MS
    const id = showToast(message, {
        ...options,
        duration,
    })

    window.setTimeout(() => {
        toast.dismiss(id)
    }, duration)

    return id
}

export const appToast = {
    success(message: Parameters<ToastFn>[0], options?: ExternalToast) {
        return autoDismiss(toast.success, message, options)
    },
    error(message: Parameters<ToastFn>[0], options?: ExternalToast) {
        return autoDismiss(toast.error, message, options)
    },
    info(message: Parameters<ToastFn>[0], options?: ExternalToast) {
        return autoDismiss(toast.info, message, options)
    },
}
