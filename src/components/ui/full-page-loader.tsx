"use client";

import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface FullPageLoaderProps {
    className?: string;
    text?: string;
    isLoading?: boolean;
}

export function FullPageLoader({ className, text, isLoading = true }: FullPageLoaderProps) {
    if (!isLoading) return null;

    return (
        <div
            className={cn(
                "fixed inset-0 z-100 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm",
                className
            )}
        >
            <Loader2 className="h-10 w-10 animate-spin text-white mb-4" />
            {text && <p className="text-zinc-200 text-sm font-medium animate-pulse">{text}</p>}
        </div>
    );
}
