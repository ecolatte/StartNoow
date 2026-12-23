'use client'

import { Badge } from "@/components/ui/badge"
import { UserAgreementModal } from "@/components/user-agreement-modal"
import { APP_NAME, APP_TAGLINE, APP_VERSION } from "@/lib/app-info"

export function AboutTab() {
    return (
        <div className="space-y-8 animate-in fade-in duration-300">
            {/* Logo & Version */}
            <div className="flex flex-col items-center text-center space-y-4">
                <div className="h-20 w-20 rounded-2xl overflow-hidden flex items-center justify-center">
                    <img
                        src="/startnoow-logo.svg"
                        alt={`${APP_NAME} Logo`}
                        className="h-20 w-20 object-contain"
                    />
                </div>
                <div>
                    <h3 className="text-xl font-bold">{APP_NAME}</h3>
                    <p className="text-sm text-muted-foreground">{APP_TAGLINE}</p>
                </div>
                <div className="flex items-center">
                    <Badge variant="secondary">{APP_VERSION}</Badge>
                </div>
            </div>

            <div className="h-px bg-border/40" />

            {/* Links */}
            <div className="space-y-3">
                <div className="space-y-1">
                    <UserAgreementModal>
                        <button
                            type="button"
                            className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                        >
                            <span className="text-sm">用户协议</span>
                            <span className="text-muted-foreground">→</span>
                        </button>
                    </UserAgreementModal>
                    <a
                        href="/privacy"
                        target="_blank"
                        className="flex items-center justify-between py-2 px-2 -mx-2 rounded-lg hover:bg-accent/50 transition-colors cursor-pointer w-[calc(100%+1rem)]"
                    >
                        <span className="text-sm">隐私政策</span>
                        <span className="text-muted-foreground">→</span>
                    </a>

                </div>
            </div>

            <div className="h-px bg-border/40" />

            {/* Contact */}
            <div className="space-y-3">
                <h4 className="text-sm font-semibold text-muted-foreground">联系我们</h4>
                <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                        <span className="text-muted-foreground">官方网站</span>
                        <a href="https://www.startnoow.com" target="_blank" className="text-primary hover:underline">www.startnoow.com</a>
                    </div>
                    <div className="flex justify-between">
                        <span className="text-muted-foreground">客服邮箱</span>
                        <a href="mailto:support@startnoow.com" className="text-primary hover:underline">support@startnoow.com</a>
                    </div>
                </div>
            </div>

            <div className="h-px bg-border/40" />

            {/* Copyright */}
            <div className="text-center text-xs text-muted-foreground space-y-1">
                <p>© 2024-2025 StartNoow. All rights reserved.</p>
                <p>Made with ❤️ for businesses worldwide</p>
            </div>
        </div>
    )
}
