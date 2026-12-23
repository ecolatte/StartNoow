"use client";

import { motion } from "framer-motion";
import {
    Map,
    ShieldCheck,
    Globe,
    FolderTree,
    ArrowUpRight,
    CheckCircle2,
    FileSearch,
    AlertCircle
} from "lucide-react";
import { useLanguage } from "@/components/marketing/language-provider";

export function Features() {
    const { t } = useLanguage();

    return (
        <section id="features" className="py-24 bg-black relative overflow-hidden">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="text-center max-w-2xl mx-auto mb-16">
                    <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                        {t.features.title}
                    </h2>
                    <p className="mt-4 text-lg text-zinc-400">
                        {t.features.subtitle}
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 auto-rows-[minmax(300px,auto)]">

                    {/* Card 1: Intelligent Project Planner (Large - Spans 2 cols) */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        className="md:col-span-2 relative group overflow-hidden rounded-3xl bg-zinc-900/50 border border-white/10 p-8 hover:bg-zinc-900/80 transition-colors"
                    >
                        <div className="absolute top-4 right-4 px-2 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-medium border border-indigo-500/30">
                            {t.features.cards.planner.badge}
                        </div>
                        <div className="absolute inset-0 bg-linear-to-br from-indigo-500/10 to-blue-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                        <div className="relative z-10 h-full flex flex-col">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-3 rounded-2xl bg-indigo-500/20 w-fit">
                                    <Map className="h-6 w-6 text-indigo-400" />
                                </div>
                                <ArrowUpRight className="h-5 w-5 text-zinc-500 group-hover:text-white transition-colors" />
                            </div>
                            <h3 className="text-xl font-semibold text-white mb-2">{t.features.cards.planner.title}</h3>
                            <p className="text-zinc-400 max-w-md">{t.features.cards.planner.description}</p>

                            {/* Visual: Tree Structure */}
                            <div className="mt-8 flex-1 relative min-h-[120px] flex items-center justify-center">
                                <div className="relative w-full max-w-md flex flex-col items-center">
                                    {/* Root Node */}
                                    <motion.div
                                        initial={{ scale: 0 }}
                                        whileInView={{ scale: 1 }}
                                        className="w-32 h-8 bg-indigo-500/20 border border-indigo-500/50 rounded flex items-center justify-center text-xs text-indigo-300 mb-4 z-10"
                                    >
                                        Launch Event
                                    </motion.div>

                                    {/* Lines */}
                                    <div className="relative w-full h-8 -mt-4 mb-2">
                                        <svg className="w-full h-full overflow-visible">
                                            <motion.path
                                                d="M 224 0 L 224 16 L 112 16 L 112 32"
                                                fill="none"
                                                stroke="rgba(99, 102, 241, 0.3)"
                                                strokeWidth="1"
                                                initial={{ pathLength: 0 }}
                                                whileInView={{ pathLength: 1 }}
                                                transition={{ duration: 1 }}
                                            />
                                            <motion.path
                                                d="M 224 16 L 336 16 L 336 32"
                                                fill="none"
                                                stroke="rgba(99, 102, 241, 0.3)"
                                                strokeWidth="1"
                                                initial={{ pathLength: 0 }}
                                                whileInView={{ pathLength: 1 }}
                                                transition={{ duration: 1 }}
                                            />
                                        </svg>
                                    </div>

                                    {/* Child Nodes */}
                                    <div className="flex gap-4 w-full justify-between px-12">
                                        <motion.div
                                            initial={{ opacity: 0, y: 10 }}
                                            whileInView={{ opacity: 1, y: 0 }}
                                            transition={{ delay: 0.5 }}
                                            className="flex-1 h-20 bg-zinc-800/50 rounded border border-white/5 p-2 space-y-2"
                                        >
                                            <div className="w-full h-1.5 bg-zinc-700/50 rounded" />
                                            <div className="w-2/3 h-1.5 bg-zinc-700/50 rounded" />
                                            <div className="w-4/5 h-1.5 bg-zinc-700/50 rounded" />
                                        </motion.div>
                                        <motion.div
                                            initial={{ opacity: 0, y: 10 }}
                                            whileInView={{ opacity: 1, y: 0 }}
                                            transition={{ delay: 0.7 }}
                                            className="flex-1 h-20 bg-zinc-800/50 rounded border border-white/5 p-2 space-y-2"
                                        >
                                            <div className="w-full h-1.5 bg-zinc-700/50 rounded" />
                                            <div className="w-3/4 h-1.5 bg-zinc-700/50 rounded" />
                                        </motion.div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </motion.div>

                    {/* Card 2: Legal Risk Guardian (Square) */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.1 }}
                        className="relative group overflow-hidden rounded-3xl bg-zinc-900/50 border border-white/10 p-8 hover:bg-zinc-900/80 transition-colors"
                    >
                        <div className="absolute top-4 right-4 px-2 py-1 rounded-full bg-red-500/20 text-red-300 text-xs font-medium border border-red-500/30">
                            {t.features.cards.risk.badge}
                        </div>
                        <div className="absolute inset-0 bg-linear-to-br from-red-500/10 to-orange-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                        <div className="relative z-10 h-full flex flex-col">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-3 rounded-2xl bg-red-500/20 w-fit">
                                    <ShieldCheck className="h-6 w-6 text-red-400" />
                                </div>
                            </div>
                            <h3 className="text-xl font-semibold text-white mb-2">{t.features.cards.risk.title}</h3>
                            <p className="text-zinc-400 text-sm">{t.features.cards.risk.description}</p>

                            {/* Visual: Risk Score */}
                            <div className="mt-auto pt-6 flex flex-col items-center">
                                <div className="relative w-24 h-24">
                                    <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                                        <circle cx="50" cy="50" r="40" fill="none" stroke="#27272a" strokeWidth="8" />
                                        <motion.circle
                                            cx="50" cy="50" r="40" fill="none" stroke="#ef4444" strokeWidth="8"
                                            strokeDasharray="251.2"
                                            strokeDashoffset="251.2"
                                            initial={{ strokeDashoffset: 251.2 }}
                                            whileInView={{ strokeDashoffset: 40 }}
                                            transition={{ duration: 1.5, delay: 0.2 }}
                                        />
                                    </svg>
                                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                                        <span className="text-2xl font-bold text-white">85</span>
                                        <span className="text-[10px] text-zinc-500 uppercase">Health</span>
                                    </div>
                                </div>
                                <div className="mt-2 flex gap-2 items-center text-xs text-red-400">
                                    <AlertCircle className="w-3 h-3" />
                                    2 Critical Risks Found
                                </div>
                            </div>
                        </div>
                    </motion.div>

                    {/* Card 3: Deep Researcher (Square) */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.2 }}
                        className="relative group overflow-hidden rounded-3xl bg-zinc-900/50 border border-white/10 p-8 hover:bg-zinc-900/80 transition-colors"
                    >
                        <div className="absolute top-4 right-4 px-2 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-medium border border-blue-500/30">
                            {t.features.cards.research.badge}
                        </div>
                        <div className="absolute inset-0 bg-linear-to-br from-blue-500/10 to-cyan-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                        <div className="relative z-10 h-full flex flex-col">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-3 rounded-2xl bg-blue-500/20 w-fit">
                                    <Globe className="h-6 w-6 text-blue-400" />
                                </div>
                            </div>
                            <h3 className="text-xl font-semibold text-white mb-2">{t.features.cards.research.title}</h3>
                            <p className="text-zinc-400 text-sm">{t.features.cards.research.description}</p>

                            {/* Visual: Web to Doc */}
                            <div className="mt-auto pt-6 relative h-24">
                                <motion.div
                                    className="absolute left-0 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-blue-500/20 flex items-center justify-center border border-blue-500/50 z-20"
                                    animate={{ x: [0, 40, 80], opacity: [1, 1, 0] }}
                                    transition={{ duration: 2, repeat: Infinity }}
                                >
                                    <Globe className="w-4 h-4 text-blue-400" />
                                </motion.div>
                                <div className="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-0.5 bg-linear-to-r from-blue-500/50 to-transparent" />
                                <div className="absolute right-0 top-0 bottom-0 w-20 bg-zinc-800 rounded border border-white/5 p-2 flex flex-col gap-1.5">
                                    <div className="w-full h-1.5 bg-zinc-600 rounded" />
                                    <div className="w-full h-1.5 bg-zinc-600 rounded" />
                                    <div className="w-2/3 h-1.5 bg-zinc-600 rounded" />
                                    <div className="mt-auto w-4 h-4 rounded-full bg-green-500/20 flex items-center justify-center self-end">
                                        <CheckCircle2 className="w-3 h-3 text-green-500" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </motion.div>

                    {/* Card 4: The Explorer (Wide, bottom - Spans 2 cols) */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.3 }}
                        className="md:col-span-2 relative group overflow-hidden rounded-3xl bg-zinc-900/50 border border-white/10 p-8 hover:bg-zinc-900/80 transition-colors"
                    >
                        <div className="absolute inset-0 bg-linear-to-br from-green-500/10 to-emerald-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                        <div className="relative z-10 h-full flex flex-col">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-3 rounded-2xl bg-green-500/20 w-fit">
                                    <FolderTree className="h-6 w-6 text-green-400" />
                                </div>
                                <ArrowUpRight className="h-5 w-5 text-zinc-500 group-hover:text-white transition-colors" />
                            </div>
                            <h3 className="text-xl font-semibold text-white mb-2">{t.features.cards.explorer.title}</h3>
                            <p className="text-zinc-400 max-w-lg">{t.features.cards.explorer.description}</p>

                            {/* Visual: File Explorer */}
                            <div className="mt-8 relative h-32 bg-black/40 rounded-lg border border-white/5 overflow-hidden flex">
                                {/* Sidebar */}
                                <div className="w-1/3 h-full border-r border-white/5 bg-white/5 p-3 space-y-2">
                                    <div className="flex items-center gap-2 text-zinc-300">
                                        <FolderTree className="w-3 h-3" />
                                        <span className="text-[10px]">Projects</span>
                                    </div>
                                    <div className="pl-4 flex items-center gap-2 text-green-400 bg-green-500/10 rounded p-1">
                                        <FolderTree className="w-3 h-3" />
                                        <span className="text-[10px]">Marketing</span>
                                    </div>
                                </div>
                                {/* Main View */}
                                <div className="flex-1 p-3 grid grid-cols-3 gap-3 content-start">
                                    {[1, 2, 3].map((i) => (
                                        <motion.div
                                            key={i}
                                            whileHover={{ scale: 1.05, backgroundColor: "rgba(255,255,255,0.1)" }}
                                            className="aspect-square bg-zinc-800/50 rounded flex flex-col items-center justify-center border border-white/5 cursor-pointer"
                                        >
                                            <FileSearch className="w-5 h-5 text-zinc-500 mb-1" />
                                            <div className="w-8 h-1 bg-zinc-700 rounded" />
                                        </motion.div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </motion.div>

                </div>
            </div>
        </section>
    );
}
