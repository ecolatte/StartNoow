import * as React from 'react'

import { cn } from '@/lib/utils'

interface ShortcutKeycapProps extends React.HTMLAttributes<HTMLElement> {
    shortcut: string
}

export function ShortcutKeycap({
    shortcut,
    className,
    ...props
}: ShortcutKeycapProps) {
    return (
        <kbd
            className={cn(
                'pointer-events-none inline-flex h-5 select-none items-center rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground opacity-100',
                className
            )}
            {...props}
        >
            {shortcut}
        </kbd>
    )
}
