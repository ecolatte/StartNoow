"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { type LucideIcon } from "lucide-react"

interface NavButtonProps {
    icon: LucideIcon
    label: string
    isActive: boolean
    isCollapsed: boolean
    badge?: number
    onClick: () => void
    className?: string
    iconColor?: string  // 自定义图标颜色
}

export function NavButton({
    icon: Icon,
    label,
    isActive,
    isCollapsed,
    badge,
    onClick,
    className,
    iconColor,
}: NavButtonProps) {
    return (
        <button
            onClick={onClick}
            className={cn(
                "w-full flex items-center py-2 text-sm rounded-lg transition-colors",
                isCollapsed ? "justify-center px-0" : "justify-between px-2",
                isActive
                    ? "bg-black/6 dark:bg-white/8 text-black dark:text-foreground"
                    : "text-black dark:text-foreground/80 hover:bg-black/3 dark:hover:bg-white/5 hover:text-black dark:hover:text-foreground",
                className
            )}
        >
            <div className={cn("flex gap-2 min-w-0", isCollapsed ? "items-center" : "items-start text-left")}>
                <div className={cn("w-4 h-4 flex items-center justify-center shrink-0", !isCollapsed && "mt-0.5")}>
                    <Icon className="h-4 w-4" style={iconColor ? { color: iconColor } : undefined} />
                </div>
                {!isCollapsed && <span className="break-words">{label}</span>}
            </div>
            {!isCollapsed && badge !== undefined && badge > 0 && (
                <span className="text-xs text-muted-foreground">{badge}</span>
            )}
        </button>
    )
}
