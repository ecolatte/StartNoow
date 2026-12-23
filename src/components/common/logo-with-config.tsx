"use client"

import { Logo } from "./logo"
import { useSiteName } from "@/contexts/config-context"

interface LogoWithConfigProps {
    size?: 'sm' | 'md' | 'lg' | 'xl'
    className?: string
    showText?: boolean
}

/**
 * 使用全局配置的 Logo 组件
 * 仅在 ConfigProvider 包裹的页面中使用
 */
export function LogoWithConfig({ size, className, showText }: LogoWithConfigProps) {
    const siteName = useSiteName()
    return <Logo size={size} className={className} showText={showText} siteName={siteName} />
}
