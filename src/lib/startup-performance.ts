"use client"

type ScheduleAfterFirstPaintOptions = {
    delayMs?: number
    timeoutMs?: number
}

type WindowWithOptionalIdleCallback = Omit<Window, 'requestIdleCallback' | 'cancelIdleCallback'> & {
    requestIdleCallback?: (
        callback: IdleRequestCallback,
        options?: IdleRequestOptions
    ) => number
    cancelIdleCallback?: (handle: number) => void
}

const STARTUP_MARK_PREFIX = 'startnoow:'

function toStartupMarkName(name: string) {
    return name.startsWith(STARTUP_MARK_PREFIX) ? name : `${STARTUP_MARK_PREFIX}${name}`
}

export function markStartup(name: string) {
    if (typeof performance === 'undefined' || typeof performance.mark !== 'function') {
        return
    }

    const markName = toStartupMarkName(name)

    try {
        performance.mark(markName)
    } catch {
        return
    }

    if (process.env.NODE_ENV !== 'production') {
        console.debug(`[startup] ${name}`, Math.round(performance.now()))
    }
}

export function measureStartup(name: string, start: string, end?: string) {
    if (typeof performance === 'undefined' || typeof performance.measure !== 'function') {
        return
    }

    try {
        performance.measure(
            toStartupMarkName(name),
            toStartupMarkName(start),
            end ? toStartupMarkName(end) : undefined
        )
    } catch {
        // Missing marks should not affect product runtime.
    }
}

export function scheduleAfterFirstPaint(
    callback: () => void,
    options: ScheduleAfterFirstPaintOptions = {}
) {
    if (typeof window === 'undefined') {
        return () => { }
    }

    const browserWindow = window as unknown as WindowWithOptionalIdleCallback
    const { delayMs = 0, timeoutMs = 2500 } = options
    let cancelled = false
    let frameId: number | null = null
    let delayTimerId: number | null = null
    let fallbackTimerId: number | null = null
    let idleCallbackId: number | null = null

    const run = () => {
        if (cancelled) return
        callback()
    }

    const scheduleIdle = () => {
        if (cancelled) return

        if (typeof browserWindow.requestIdleCallback === 'function') {
            idleCallbackId = browserWindow.requestIdleCallback(run, { timeout: timeoutMs })
            return
        }

        fallbackTimerId = browserWindow.setTimeout(run, 0)
    }

    frameId = browserWindow.requestAnimationFrame(() => {
        if (delayMs > 0) {
            delayTimerId = browserWindow.setTimeout(scheduleIdle, delayMs)
            return
        }

        scheduleIdle()
    })

    return () => {
        cancelled = true

        if (frameId !== null) {
            browserWindow.cancelAnimationFrame(frameId)
        }

        if (delayTimerId !== null) {
            browserWindow.clearTimeout(delayTimerId)
        }

        if (fallbackTimerId !== null) {
            browserWindow.clearTimeout(fallbackTimerId)
        }

        if (idleCallbackId !== null && typeof browserWindow.cancelIdleCallback === 'function') {
            browserWindow.cancelIdleCallback(idleCallbackId)
        }
    }
}
