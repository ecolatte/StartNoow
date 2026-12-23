"use client";

import { useRef, useState, useEffect } from "react";
import { motion, useScroll } from "framer-motion";
import { useLanguage } from "@/components/marketing/language-provider";
import { Brain, MousePointer2, Database, Search, Loader2 } from "lucide-react";

export function Scrollytelling() {
    const { t } = useLanguage();
    const containerRef = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ["start start", "end end"],
    });

    const [activeStep, setActiveStep] = useState(0);

    useEffect(() => {
        const unsubscribe = scrollYProgress.on("change", (latest) => {
            const nextStep = latest < 0.33 ? 0 : latest < 0.66 ? 1 : 2;
            setActiveStep((current) => (current === nextStep ? current : nextStep));
        });
        return () => unsubscribe();
    }, [scrollYProgress]);

    return (
        <section ref={containerRef} style={{ position: 'relative' }} className="relative h-[300vh] bg-black">
            <div className="sticky top-0 h-screen flex items-center overflow-hidden">
                <div className="mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-12 items-center">

                    {/* Left: Text Content */}
                    <div className="space-y-24">
                        {t.scrollytelling.steps.map((step, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0.2 }}
                                animate={{ opacity: activeStep === index ? 1 : 0.2 }}
                                transition={{ duration: 0.5 }}
                                className="space-y-4"
                            >
                                <h2 className="text-4xl font-bold text-white">{step.title}</h2>
                                <p className="text-xl text-zinc-400">{step.subtitle}</p>
                            </motion.div>
                        ))}
                    </div>

                    {/* Right: Visual Content */}
                    <div className="relative h-[500px] w-full bg-zinc-900/50 rounded-2xl border border-white/10 overflow-hidden shadow-2xl">
                        {/* Step 1: The Brain */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: activeStep === 0 ? 1 : 0 }}
                            transition={{ duration: 0.5 }}
                            className="absolute inset-0 flex items-center justify-center p-8"
                        >
                            <div className="w-full max-w-md bg-zinc-950 rounded-lg border border-white/10 p-6 space-y-4 relative overflow-hidden">
                                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-purple-500 animate-pulse" />
                                <div className="flex items-center gap-3 text-blue-400 mb-4">
                                    <Brain className="h-6 w-6" />
                                    <span className="font-mono text-sm">{t.scrollytelling.steps[0].status}</span>
                                </div>
                                <div className="space-y-2">
                                    <div className="h-2 w-3/4 bg-zinc-800 rounded animate-pulse" />
                                    <div className="h-2 w-1/2 bg-zinc-800 rounded animate-pulse delay-75" />
                                    <div className="h-2 w-5/6 bg-zinc-800 rounded animate-pulse delay-150" />
                                </div>
                                <div className="mt-6 p-4 bg-blue-500/10 rounded border border-blue-500/20">
                                    <div className="flex items-center gap-2 text-blue-300 text-sm">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        Analyzing project requirements...
                                    </div>
                                </div>
                            </div>
                        </motion.div>

                        {/* Step 2: The Hands */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: activeStep === 1 ? 1 : 0 }}
                            transition={{ duration: 0.5 }}
                            className="absolute inset-0 p-8"
                        >
                            <div className="w-full h-full bg-white/5 rounded-lg border border-white/10 p-6 relative">
                                {/* Form Mockup */}
                                <div className="space-y-4 max-w-sm mx-auto mt-8">
                                    <div className="space-y-2">
                                        <div className="h-4 w-20 bg-zinc-700 rounded" />
                                        <div className="h-10 w-full bg-zinc-800 rounded border border-white/10 flex items-center px-3 text-zinc-400 text-sm">
                                            Project Alpha
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <div className="h-4 w-20 bg-zinc-700 rounded" />
                                        <div className="h-24 w-full bg-zinc-800 rounded border border-white/10 p-3 text-zinc-400 text-sm">
                                            Launch marketing campaign for Q4...
                                        </div>
                                    </div>
                                    <div className="h-10 w-32 bg-blue-600 rounded flex items-center justify-center text-white text-sm font-medium">
                                        Create Project
                                    </div>
                                </div>

                                {/* Animated Cursor */}
                                <motion.div
                                    animate={{
                                        x: [0, 100, 100, 0],
                                        y: [0, 50, 150, 200]
                                    }}
                                    transition={{ duration: 4, repeat: Infinity }}
                                    className="absolute top-10 left-10 pointer-events-none"
                                >
                                    <MousePointer2 className="h-6 w-6 text-white fill-black" />
                                    <div className="absolute left-6 top-2 bg-blue-500 text-white text-xs px-2 py-1 rounded whitespace-nowrap">
                                        {t.scrollytelling.steps[1].action}
                                    </div>
                                </motion.div>
                            </div>
                        </motion.div>

                        {/* Step 3: The Context */}
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: activeStep === 2 ? 1 : 0 }}
                            transition={{ duration: 0.5 }}
                            className="absolute inset-0 flex items-center justify-center p-8"
                        >
                            <div className="w-full max-w-md relative">
                                {/* Search Bar */}
                                <div className="bg-zinc-900 border border-white/10 rounded-full h-12 flex items-center px-4 gap-3 shadow-xl relative z-10">
                                    <Search className="h-5 w-5 text-zinc-400" />
                                    <span className="text-white">{t.scrollytelling.steps[2].search}</span>
                                    <span className="w-[2px] h-5 bg-blue-500 animate-pulse" />
                                </div>

                                {/* Connected Nodes */}
                                <div className="absolute top-16 left-0 right-0 h-64">
                                    <motion.div
                                        initial={{ scale: 0, opacity: 0 }}
                                        animate={{ scale: 1, opacity: 1 }}
                                        transition={{ delay: 0.2 }}
                                        className="absolute top-4 left-0 bg-zinc-800 p-3 rounded-lg border border-white/10 flex items-center gap-2 w-48"
                                    >
                                        <Database className="h-4 w-4 text-purple-400" />
                                        <div className="text-xs text-zinc-300">Contract_v1.pdf</div>
                                        <div className="absolute -top-4 left-8 w-[2px] h-4 bg-white/10" />
                                    </motion.div>

                                    <motion.div
                                        initial={{ scale: 0, opacity: 0 }}
                                        animate={{ scale: 1, opacity: 1 }}
                                        transition={{ delay: 0.4 }}
                                        className="absolute top-20 right-0 bg-zinc-800 p-3 rounded-lg border border-white/10 flex items-center gap-2 w-48"
                                    >
                                        <Database className="h-4 w-4 text-green-400" />
                                        <div className="text-xs text-zinc-300">Project brief</div>
                                        <div className="absolute -top-10 right-20 w-[2px] h-10 bg-white/10" />
                                    </motion.div>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                </div>
            </div>
        </section>
    );
}
