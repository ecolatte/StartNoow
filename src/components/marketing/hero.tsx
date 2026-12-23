"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/marketing/language-provider";
import { cn } from "@/lib/utils";
import { EnterpriseHeroDemo } from "./enterprise-hero-demo";
import { usePageVisibility } from "./use-page-visibility";

export function Hero() {
    const { t, language } = useLanguage();
    const { title, cycling, titleHighlight, description, demo } = t.hero;
    const isPageVisible = usePageVisibility();
    const reduceMotion = useReducedMotion();
    const [index, setIndex] = useState(0);
    const word = cycling.words[index];
    const wordCount = cycling.words.length;
    const chinese = language === "cn";

    useEffect(() => {
        if (!isPageVisible || reduceMotion) return;

        const interval = window.setInterval(() => {
            setIndex((current) => (current + 1) % wordCount);
        }, 3000);
        return () => window.clearInterval(interval);
    }, [isPageVisible, reduceMotion, wordCount]);

    return (
        <section
            aria-labelledby="home-hero-title"
            className="relative isolate flex min-h-svh items-center bg-black pt-16"
        >
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_74%_49%,rgba(78,94,195,0.15),transparent_49%)]"
            />
            <div className="mx-auto grid w-full max-w-7xl items-center gap-7 px-5 py-8 sm:gap-9 sm:px-8 sm:py-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.65fr)] lg:gap-10 xl:gap-14">
                <div className="@container min-w-0 max-w-xl">
                    <h1
                        id="home-hero-title"
                        className="font-bold leading-tight tracking-tight text-gray-300 motion-safe:animate-in fade-in-0 slide-in-from-bottom-5 duration-500"
                    >
                        <span className="mb-2 block pl-0.5 text-[clamp(1.75rem,10cqw,2.5rem)] font-medium opacity-80">{title}</span>
                        <span key={language} className={cn(
                            "my-1 flex h-[1.3em] items-center gap-[0.2em] whitespace-nowrap",
                            chinese ? "text-[clamp(2.375rem,17cqw,4.5rem)]" : "text-[clamp(1.625rem,9.5cqw,3.625rem)]",
                        )}>
                            {cycling.prefix && <span>{cycling.prefix}</span>}
                            <AnimatePresence initial={false} mode="wait">
                                <motion.span
                                    key={word}
                                    initial={{ y: 20, opacity: 0 }}
                                    animate={{ y: 0, opacity: 1 }}
                                    exit={{ y: -20, opacity: 0 }}
                                    transition={{ duration: 0.3 }}
                                    className="inline-block bg-linear-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent"
                                >
                                    {word}
                                </motion.span>
                            </AnimatePresence>
                        </span>
                        <span className={cn(
                            "block whitespace-nowrap",
                            chinese ? "text-[clamp(2.125rem,15cqw,3.875rem)]" : "text-[clamp(1.5rem,8.5cqw,3.5rem)]",
                        )}>
                            {titleHighlight}
                        </span>
                    </h1>
                    <p className="mt-5 max-w-[25rem] text-base leading-7 text-zinc-400 sm:mt-6 sm:text-[17px] sm:leading-8">
                        {description}
                    </p>
                </div>
                <EnterpriseHeroDemo key={language} copy={demo} />
            </div>
        </section>
    );
}
