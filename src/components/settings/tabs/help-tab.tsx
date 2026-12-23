'use client'

import { APP_VERSION } from "@/lib/app-info"

export function HelpTab() {
    return (
        <div className="space-y-8 animate-in fade-in duration-300">
            {/* Quick Links */}
            <div className="space-y-1">
                <a
                    href="/help/getting-started"
                    target="_blank"
                    className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                >
                    <span className="text-sm">新手指南</span>
                    <span className="text-muted-foreground">→</span>
                </a>
                <a
                    href="/help/features"
                    target="_blank"
                    className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                >
                    <span className="text-sm">功能介绍</span>
                    <span className="text-muted-foreground">→</span>
                </a>
                <a
                    href="/help/faq"
                    target="_blank"
                    className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                >
                    <span className="text-sm">常见问题</span>
                    <span className="text-muted-foreground">→</span>
                </a>
            </div>

            <div className="h-px bg-border/40" />

            {/* Support */}
            <div className="space-y-1">
                <a
                    href="mailto:support@startnoow.com"
                    className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                >
                    <span className="text-sm">联系客服</span>
                    <span className="text-muted-foreground">support@startnoow.com</span>
                </a>
                <a
                    href="mailto:support@startnoow.com?subject=%E3%80%90StartNoow%20Feedback%E3%80%91"
                    className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                >
                    <span className="text-sm">提交反馈</span>
                    <span className="text-muted-foreground">→</span>
                </a>
            </div>

            <div className="h-px bg-border/40" />

            {/* Community & Updates */}
            <div className="space-y-1">
                <a
                    href="https://discord.gg/startnoow"
                    target="_blank"
                    className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                >
                    <span className="text-sm">Discord 社区</span>
                    <span className="text-muted-foreground">→</span>
                </a>
                <a
                    href="/changelog"
                    target="_blank"
                    className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                >
                    <span className="text-sm">更新日志</span>
                    <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-medium border border-primary/20">{APP_VERSION}</span>
                        <span className="text-muted-foreground">→</span>
                    </div>
                </a>
            </div>
        </div>
    )
}
