"use client";

import Link from "next/link";
import Image from "next/image";
import { Globe } from "lucide-react";
import { LanguageProvider, useLanguage } from "@/components/marketing/language-provider";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function AuthLayoutContent({ children }: { children: React.ReactNode }) {
    const { setLanguage, t } = useLanguage();

    return (
        <div className="relative min-h-screen overflow-hidden bg-white dark:bg-[#191919]">
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(17,24,39,0.06),_transparent_38%),linear-gradient(180deg,_#ffffff_0%,_#f5f7fb_100%)] dark:bg-[radial-gradient(circle_at_top,_rgba(61,139,253,0.10),_transparent_26%),radial-gradient(circle_at_bottom_right,_rgba(16,185,129,0.14),_transparent_30%),linear-gradient(180deg,_#0b0d0f_0%,_#101214_52%,_#14181d_100%)]" />
                <div className="absolute inset-x-0 top-0 h-px bg-zinc-200/70 dark:bg-white/6" />
            </div>

            <div className="relative z-10 flex min-h-screen flex-col">
                {/* Header with Logo and Language Switcher */}
                <header className="w-full px-6 py-4 flex items-center justify-between">
                    {/* Logo - Left aligned */}
                    <Link href="/" className="flex items-center gap-1.5 group">
                        <div className="relative h-8 w-8">
                            <Image src="/startnoow-logo.svg" alt="StartNoow Logo" fill className="object-contain" priority />
                        </div>
                        <span className="text-lg font-semibold text-zinc-900 tracking-tight dark:text-zinc-100">
                            StartNoow
                        </span>
                    </Link>

                    {/* Language Switcher - Right aligned */}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-white/5">
                                <Globe className="h-5 w-5" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="bg-white border-zinc-200 dark:bg-[#17191c] dark:border-white/8 dark:text-zinc-100">
                            <DropdownMenuItem onClick={() => setLanguage("en")} className="cursor-pointer">
                                English
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setLanguage("cn")} className="cursor-pointer">
                                中文
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </header>

                {/* Main Content - Centered */}
                <main className="flex-1 flex flex-col items-center justify-center px-4 pb-16">
                    <div className="w-full max-w-[400px]">
                        {children}
                    </div>
                </main>

                {/* Footer */}
                <footer className="py-6 text-center">
                    <div className="flex items-center justify-center gap-4 text-sm text-zinc-500 dark:text-zinc-400">
                        <Link href="/terms" className="hover:text-zinc-700 hover:underline dark:hover:text-zinc-200">
                            {t.auth.termsOfService}
                        </Link>
                        <span>|</span>
                        <Link href="/privacy" className="hover:text-zinc-700 hover:underline dark:hover:text-zinc-200">
                            {t.auth.privacyPolicy}
                        </Link>
                    </div>
                </footer>
            </div>
        </div>
    );
}

export default function AuthLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <LanguageProvider>
            <AuthLayoutContent>{children}</AuthLayoutContent>
        </LanguageProvider>
    );
}
