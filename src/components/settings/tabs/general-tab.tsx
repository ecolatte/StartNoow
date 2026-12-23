'use client'

import { useTheme } from "next-themes"
import { useLanguage } from "@/components/marketing/language-provider"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sun, Moon, Monitor } from "lucide-react"

export function GeneralTab() {
    const { theme, setTheme } = useTheme()
    const { language, setLanguage } = useLanguage()

    return (
        <div className="space-y-8 animate-in fade-in duration-300">
            {/* 外观 */}
            <div className="flex items-center justify-between">
                <div className="space-y-1">
                    <Label className="text-base">外观</Label>
                    <p className="text-xs text-muted-foreground">设置应用的主题模式。</p>
                </div>
                <Select value={theme} onValueChange={setTheme}>
                    <SelectTrigger className="w-[140px]">
                        <SelectValue placeholder="选择主题" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="light">
                            <div className="flex items-center gap-2">
                                <Sun className="h-4 w-4" /> 浅色
                            </div>
                        </SelectItem>
                        <SelectItem value="dark">
                            <div className="flex items-center gap-2">
                                <Moon className="h-4 w-4" /> 深色
                            </div>
                        </SelectItem>
                        <SelectItem value="system">
                            <div className="flex items-center gap-2">
                                <Monitor className="h-4 w-4" /> 跟随系统
                            </div>
                        </SelectItem>
                    </SelectContent>
                </Select>
            </div>

            <div className="h-px bg-border/40" />

            {/* 语言 */}
            <div className="flex items-center justify-between">
                <div className="space-y-1">
                    <Label className="text-base">语言</Label>
                    <p className="text-xs text-muted-foreground">选择应用的显示语言。</p>
                </div>
                <Select value={language} onValueChange={(v: 'en' | 'cn') => setLanguage(v)}>
                    <SelectTrigger className="w-[140px]">
                        <SelectValue placeholder="选择语言" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="cn">简体中文</SelectItem>
                        <SelectItem value="en">English (US)</SelectItem>
                    </SelectContent>
                </Select>
            </div>
        </div>
    )
}
