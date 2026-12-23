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

function OnboardingLayoutContent({ children }: { children: React.ReactNode }) {
    const { setLanguage, t } = useLanguage();

    return (
        <div className="min-h-screen flex flex-col relative overflow-hidden">
            {/* Solid Dark Background */}
            <div className="absolute inset-0 bg-zinc-950 -z-20" />



            {/* Main Content - Full width, centered */}
            <div className="flex-1 flex flex-col relative z-10 w-full h-full">


                {/* Content Area - No card constraints */}
                <div className="flex-1 flex items-center justify-center p-4">
                    {children}
                </div>
            </div>


        </div>
    );
}

export default function OnboardingLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <LanguageProvider>
            <OnboardingLayoutContent>{children}</OnboardingLayoutContent>
        </LanguageProvider>
    );
}
