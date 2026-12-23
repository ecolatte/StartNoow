'use client'

import * as React from 'react'

export function useElementWidth<T extends HTMLElement>(ref: React.RefObject<T | null>) {
    const [width, setWidth] = React.useState(0)

    React.useLayoutEffect(() => {
        if (!ref.current) return

        const observer = new ResizeObserver(([entry]) => {
            setWidth(entry.contentRect.width)
        })

        observer.observe(ref.current)
        return () => observer.disconnect()
    }, [ref])

    return width
}
