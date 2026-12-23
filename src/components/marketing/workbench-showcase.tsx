"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    FileText,
    MessageSquare,
    Search,
    Split,
    Layout,
    Bot,
    ChevronRight,
    GitBranch,
    ShieldAlert,
    Home,
    Files,
    Settings,
    Clock,
    TrendingUp,
    Users,
    Code
} from "lucide-react";
import { useLanguage } from "@/components/marketing/language-provider";
import { cn } from "@/lib/utils";
import { usePageVisibility } from "@/components/marketing/use-page-visibility";

const ICON_MAP: Record<string, React.ElementType> = {
    shield: ShieldAlert,
    clock: Clock,
    trend: TrendingUp,
    users: Users,
    search: Search,
    code: Code
};

type ScenarioItem = {
    icon: string;
    title: string;
    desc: string;
};

export function WorkbenchShowcase() {
    const { t } = useLanguage();
    const isPageVisible = usePageVisibility();
    const [currentIndex, setCurrentIndex] = useState(0);
    // Add a safe check for scenarios to avoid runtime errors if translation is missing (though we just added it)
    const scenarios = t.workbench.scenarios || [];
    const currentScenario = scenarios[currentIndex];

    useEffect(() => {
        if (!scenarios.length || !isPageVisible) return;
        const timer = setInterval(() => {
            setCurrentIndex((prev) => (prev + 1) % scenarios.length);
        }, 5000);
        return () => clearInterval(timer);
    }, [isPageVisible, scenarios.length]);

    if (!currentScenario) return null;

    return (
        <section className="py-24 bg-black relative overflow-hidden">
            {/* Background Gradients */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-[1000px] h-[500px] bg-indigo-500/10 blur-[100px] rounded-full pointer-events-none" />
            <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-purple-500/10 blur-[100px] rounded-full pointer-events-none" />

            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="text-center max-w-3xl mx-auto mb-16">
                    <motion.h2
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        className="text-3xl font-bold tracking-tight text-white sm:text-5xl mb-6"
                    >
                        {t.workbench.title} <span className="text-transparent bg-clip-text bg-linear-to-r from-indigo-400 to-purple-400">{t.workbench.titleHighlight}</span>
                    </motion.h2>
                    <motion.p
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.1 }}
                        className="text-lg text-zinc-400"
                    >
                        {t.workbench.subtitle}
                    </motion.p>
                </div>

                {/* IDE Container */}
                <motion.div
                    initial={{ opacity: 0, y: 40, scale: 0.95 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.8, ease: "easeOut" }}
                    className="relative w-full aspect-video bg-zinc-900/80 backdrop-blur-xl rounded-2xl border border-white/10 shadow-2xl overflow-hidden flex flex-col"
                >
                    {/* Window Controls */}
                    <div className="h-10 border-b border-white/5 flex items-center px-4 gap-2 bg-white/5 shrink-0">
                        <div className="flex gap-2">
                            <div className="w-3 h-3 rounded-full bg-red-500/20 border border-red-500/50" />
                            <div className="w-3 h-3 rounded-full bg-yellow-500/20 border border-yellow-500/50" />
                            <div className="w-3 h-3 rounded-full bg-green-500/20 border border-green-500/50" />
                        </div>
                        <div className="ml-4 px-3 py-1 bg-black/20 rounded text-xs text-zinc-500 font-mono flex items-center gap-2">
                            <Search className="w-3 h-3" />
                            {t.workbench.ui.searchPlaceholder}
                        </div>
                        <div className="ml-auto flex items-center gap-3">
                            <AnimatePresence mode="wait">
                                <motion.span
                                    key={currentScenario.context}
                                    initial={{ opacity: 0, y: -5 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: 5 }}
                                    className="text-xs text-zinc-500 hidden sm:block"
                                >
                                    {currentScenario.context}
                                </motion.span>
                            </AnimatePresence>
                            <div className="w-6 h-6 rounded-full bg-indigo-500/20 flex items-center justify-center">
                                <span className="text-[10px] text-indigo-300">AI</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex-1 flex overflow-hidden">
                        {/* Left Rail */}
                        <div className="w-12 border-r border-white/5 flex flex-col items-center py-4 gap-4 bg-black/20 shrink-0">
                            <div className="p-2 rounded hover:bg-white/5 text-zinc-400 hover:text-white transition-colors cursor-pointer">
                                <Home className="w-5 h-5" />
                            </div>
                            <div className="p-2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 cursor-pointer">
                                <Files className="w-5 h-5" />
                            </div>
                            <div className="p-2 rounded hover:bg-white/5 text-zinc-400 hover:text-white transition-colors cursor-pointer">
                                <Search className="w-5 h-5" />
                            </div>
                            <div className="mt-auto p-2 rounded hover:bg-white/5 text-zinc-400 hover:text-white transition-colors cursor-pointer">
                                <Settings className="w-5 h-5" />
                            </div>
                        </div>

                        {/* Left Sidebar (Explorer) */}
                        <div className="w-60 border-r border-white/5 bg-black/10 flex flex-col shrink-0">
                            <div className="p-3 text-xs font-semibold text-zinc-500 uppercase tracking-wider">{t.workbench.explorer.title}</div>
                            <div className="space-y-1 px-2">
                                <div className="flex items-center gap-2 px-2 py-1.5 text-zinc-400 hover:text-white hover:bg-white/5 rounded cursor-pointer">
                                    <ChevronRight className="w-3 h-3" />
                                    <span className="text-sm">{t.workbench.explorer.myProjects}</span>
                                </div>
                                <div className="pl-4 space-y-1">
                                    <div className="flex items-center gap-2 px-2 py-1.5 text-zinc-400 hover:text-white hover:bg-white/5 rounded cursor-pointer">
                                        <ChevronRight className="w-3 h-3 rotate-90" />
                                        <span className="text-sm">{t.workbench.explorer.launchEvent}</span>
                                    </div>
                                    <div className="pl-4 space-y-1">
                                        <div className={cn(
                                            "flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer transition-colors",
                                            currentScenario.id === 'planning' ? "bg-white/5 text-white border border-white/5" : "text-zinc-400 hover:text-white hover:bg-white/5"
                                        )}>
                                            <Layout className="w-3 h-3 text-purple-400" />
                                            <span className="text-sm">{t.workbench.explorer.blueprint}</span>
                                        </div>
                                        <div className={cn(
                                            "flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer transition-colors",
                                            currentScenario.id === 'risk' ? "bg-white/5 text-white border border-white/5" : "text-zinc-400 hover:text-white hover:bg-white/5"
                                        )}>
                                            <FileText className="w-3 h-3 text-blue-400" />
                                            <span className="text-sm">ContractMSA.pdf</span>
                                        </div>
                                        <div className={cn(
                                            "flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer transition-colors",
                                            currentScenario.id === 'research' ? "bg-white/5 text-white border border-white/5" : "text-zinc-400 hover:text-white hover:bg-white/5"
                                        )}>
                                            <GitBranch className="w-3 h-3 text-green-400" />
                                            <span className="text-sm">Market_Report.md</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Center (Main Editor) */}
                        <div className="flex-1 bg-zinc-900/50 relative overflow-hidden flex flex-col">
                            {/* Tab Bar */}
                            <div className="h-9 border-b border-white/5 flex items-center px-4 bg-white/5">
                                <AnimatePresence mode="wait">
                                    <motion.div
                                        key={currentScenario.file}
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: 10 }}
                                        className="flex items-center gap-2 text-sm text-zinc-300"
                                    >
                                        <FileText className="w-3 h-3 text-blue-400" />
                                        {currentScenario.file}
                                    </motion.div>
                                </AnimatePresence>
                            </div>

                            {/* Editor Content */}
                            <div className="p-8 space-y-4 opacity-80 overflow-y-auto relative">
                                {/* Abstract Content Representation */}
                                <div className="w-1/2 h-8 bg-zinc-800 rounded mb-8 animate-pulse" />
                                <div className="w-full h-4 bg-zinc-800/50 rounded" />
                                <div className="w-full h-4 bg-zinc-800/50 rounded" />
                                <div className="w-3/4 h-4 bg-zinc-800/50 rounded" />
                                <div className="py-4">
                                    <div className="w-full h-px bg-white/5" />
                                </div>

                                <AnimatePresence mode="wait">
                                    <motion.div
                                        key={currentScenario.id}
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -20 }}
                                        transition={{ duration: 0.4 }}
                                    >
                                        {/* Dynamic "Selection" or "Focus" Area based on scenario */}
                                        <div className={cn(
                                            "relative group cursor-pointer p-4 -m-4 rounded-lg border",
                                            currentScenario.statusColor === 'red' ? "bg-red-500/5 border-red-500/20" :
                                                currentScenario.statusColor === 'green' ? "bg-emerald-500/5 border-emerald-500/20" :
                                                    "bg-blue-500/5 border-blue-500/20"
                                        )}>
                                            <div className="w-full h-4 bg-zinc-800/80 rounded mb-3" />
                                            <div className="w-5/6 h-4 bg-zinc-800/80 rounded" />
                                        </div>
                                    </motion.div>
                                </AnimatePresence>

                                <div className="w-full h-4 bg-zinc-800/50 rounded" />
                                <div className="w-full h-4 bg-zinc-800/50 rounded" />
                            </div>
                        </div>

                        {/* Right (Split/AI) */}
                        <motion.div
                            className="w-[300px] border-l border-white/5 flex flex-col bg-black/40 shrink-0"
                            initial={{ x: 200, opacity: 0 }}
                            whileInView={{ x: 0, opacity: 1 }}
                            transition={{ delay: 0.5, duration: 0.5, ease: "circOut" }}
                            viewport={{ once: true }}
                        >
                            {/* Split Header */}
                            <div className="h-9 border-b border-white/5 flex items-center px-4 bg-white/5 justify-between">
                                <AnimatePresence mode="wait">
                                    <motion.div
                                        key={currentScenario.aiHeader}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        className="flex items-center gap-2 text-sm text-white font-medium"
                                    >
                                        <Bot className="w-3 h-3 text-indigo-400" />
                                        {currentScenario.aiHeader}
                                    </motion.div>
                                </AnimatePresence>
                                <Split className="w-3 h-3 text-zinc-500" />
                            </div>

                            <div className="flex-1 flex flex-col relative overflow-hidden">
                                {/* Dynamic Artifact Content */}
                                <div className="flex-1 p-4 overflow-y-auto">
                                    <AnimatePresence mode="wait">
                                        <motion.div
                                            key={currentScenario.id}
                                            initial={{ opacity: 0, x: 20 }}
                                            animate={{ opacity: 1, x: 0 }}
                                            exit={{ opacity: 0, x: -20 }}
                                            transition={{ duration: 0.4 }}
                                            className="bg-zinc-900 border border-white/10 rounded-lg p-4 mb-4"
                                        >
                                            <div className="flex items-center justify-between mb-4">
                                                <h4 className="text-sm font-medium text-white">{currentScenario.tab}</h4>
                                                <div className={cn(
                                                    "px-2 py-1 rounded text-xs font-bold border",
                                                    currentScenario.statusColor === 'red' ? "bg-red-500/20 text-red-400 border-red-500/30" :
                                                        currentScenario.statusColor === 'green' ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" :
                                                            "bg-blue-500/20 text-blue-400 border-blue-500/30"
                                                )}>
                                                    {currentScenario.status}
                                                </div>
                                            </div>

                                            {/* Status Bar / Progress Bar */}
                                            <div className="relative h-1.5 bg-zinc-800 rounded-full overflow-hidden mb-6">
                                                <motion.div
                                                    initial={{ width: "0%" }}
                                                    animate={{ width: "100%" }}
                                                    transition={{ duration: 1.5, ease: "easeOut" }}
                                                    className={cn(
                                                        "absolute top-0 left-0 h-full",
                                                        currentScenario.statusColor === 'red' ? "bg-red-500" :
                                                            currentScenario.statusColor === 'green' ? "bg-emerald-500" :
                                                                "bg-blue-500"
                                                    )}
                                                />
                                            </div>

                                            <div className="space-y-4">
                                                {(currentScenario.items as ScenarioItem[]).map((item, idx) => {
                                                    const Icon = ICON_MAP[item.icon] || ShieldAlert;
                                                    return (
                                                        <motion.div
                                                            key={idx}
                                                            initial={{ opacity: 0, y: 10 }}
                                                            animate={{ opacity: 1, y: 0 }}
                                                            transition={{ delay: 0.2 + idx * 0.1 }}
                                                            className="flex gap-3"
                                                        >
                                                            <div className={cn(
                                                                "p-1.5 rounded h-fit",
                                                                currentScenario.statusColor === 'red' ? "bg-red-500/10 text-red-500" :
                                                                    currentScenario.statusColor === 'green' ? "bg-emerald-500/10 text-emerald-500" :
                                                                        "bg-blue-500/10 text-blue-500"
                                                            )}>
                                                                <Icon className="w-3.5 h-3.5" />
                                                            </div>
                                                            <div>
                                                                <div className="text-xs text-zinc-300 font-medium mb-0.5">{item.title}</div>
                                                                <p className="text-[10px] text-zinc-500 leading-relaxed">
                                                                    {item.desc}
                                                                </p>
                                                            </div>
                                                        </motion.div>
                                                    );
                                                })}
                                            </div>

                                            <div className="mt-4 pt-4 border-t border-white/5">
                                                <button className="w-full py-1.5 rounded bg-indigo-500 hover:bg-indigo-600 text-white text-xs transition-colors">
                                                    {currentScenario.buttonText || t.workbench.ui.autoFix}
                                                </button>
                                            </div>
                                        </motion.div>
                                    </AnimatePresence>
                                </div>

                                {/* Chat Interface at bottom */}
                                <div className="h-32 border-t border-white/5 bg-zinc-900/50 p-3 shrink-0">
                                    <div className="flex items-start gap-2 mb-2">
                                        <div className="w-5 h-5 rounded bg-indigo-500/20 flex items-center justify-center shrink-0">
                                            <Bot className="w-3 h-3 text-indigo-400" />
                                        </div>
                                        <AnimatePresence mode="wait">
                                            <motion.div
                                                key={currentScenario.chat}
                                                initial={{ opacity: 0, y: 5 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: -5 }}
                                                className="text-[10px] text-zinc-400 bg-white/5 p-2 rounded-lg rounded-tl-none"
                                            >
                                                {currentScenario.chat}
                                            </motion.div>
                                        </AnimatePresence>
                                    </div>
                                    <div className="mt-auto relative">
                                        <input
                                            type="text"
                                            placeholder={t.workbench.ui.chatInput}
                                            disabled
                                            className="w-full bg-black/50 border border-white/10 rounded px-3 py-1.5 text-xs text-zinc-300 focus:outline-none focus:border-indigo-500/50"
                                        />
                                        <div className="absolute right-1.5 top-1.5 p-0.5 bg-indigo-500 rounded cursor-pointer">
                                            <MessageSquare className="w-2.5 h-2.5 text-white" />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </div>

                    {/* Timeline Progress Indicators at Bottom of Window */}
                    <div className="h-1 bg-black/50 flex">
                        {scenarios.map((_, idx) => (
                            <div key={idx} className="flex-1 h-full relative bg-white/5">
                                {idx === currentIndex && (
                                    <motion.div
                                        className="absolute top-0 left-0 h-full bg-indigo-500"
                                        initial={{ width: "0%" }}
                                        animate={{ width: "100%" }}
                                        transition={{ duration: 5, ease: "linear" }}
                                    />
                                )}
                            </div>
                        ))}
                    </div>
                </motion.div>
            </div>
        </section>
    );
}
