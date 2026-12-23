"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Cpu, Workflow, AlertTriangle, Zap, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/components/marketing/language-provider";
import { cn } from "@/lib/utils";
import { usePageVisibility } from "@/components/marketing/use-page-visibility";

export function IrsDemo() {
    const { language } = useLanguage();
    const isPageVisible = usePageVisibility();
    const [step, setStep] = useState(0);

    useEffect(() => {
        if (!isPageVisible) return;

        const timer = setInterval(() => {
            setStep((s) => (s + 1) % 4);
        }, 4000);
        return () => clearInterval(timer);
    }, [isPageVisible]);

    const isZh = language === "cn";

    const steps = [
        {
            title: isZh ? "全局资源监控" : "Global Resource Monitoring",
            desc: isZh ? "IRS 持续监听项目运行时的全局资源与任务负载，实时捕获各节点的健康指标和进度。" : "IRS continuously monitors global resources and task loads, capturing node health metrics in real-time.",
            color: "text-cyan-400",
            bg: "bg-cyan-500/10",
            border: "border-cyan-500/30",
            indicator: "bg-cyan-500 shadow-[0_0_12px_rgba(6,182,212,0.8)]"
        },
        {
            title: isZh ? "冲突与风险预警" : "Conflict & Risk Alert",
            desc: isZh ? "发现核心业务节点出现严重的资源超载与时间冲突，存在项目延期风险。" : "Detected critical resource overload and timeline conflicts on core nodes, risking project delay.",
            color: "text-amber-400",
            bg: "bg-amber-500/10",
            border: "border-amber-500/30",
            indicator: "bg-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.8)]"
        },
        {
            title: isZh ? "AI 介入与推演" : "AI Intervention & Simulation",
            desc: isZh ? "自动唤醒 AI Agent，结合过往数据与团队负载，在沙盒中重新编排任务优先级与时间线。" : "Auto-awoke AI Agent to re-orchestrate priorities and timelines in sandbox based on historical data.",
            color: "text-purple-400",
            bg: "bg-purple-500/10",
            border: "border-purple-500/30",
            indicator: "bg-purple-500 shadow-[0_0_12px_rgba(168,85,247,0.8)]"
        },
        {
            title: isZh ? "自动优化与修复" : "Auto-Optimization & Fix",
            desc: isZh ? "调度完成！资源重新分配并达成全局平衡，项目恢复健康状态并继续推进。" : "Dispatch complete! Resources reallocated achieving global balance, project restored to healthy state.",
            color: "text-emerald-400",
            bg: "bg-emerald-500/10",
            border: "border-emerald-500/30",
            indicator: "bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.8)]"
        }
    ];

    return (
        <section className="relative pb-24 pt-8">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    className="relative overflow-hidden rounded-[2.5rem] border border-white/10 bg-zinc-950/80 shadow-[0_0_80px_rgba(6,182,212,0.08)] backdrop-blur-xl"
                >
                    {/* Header Controls */}
                    <div className="flex h-14 items-center justify-between border-b border-white/10 bg-white/[0.02] px-6">
                        <div className="flex gap-2">
                            <div className="h-3 w-3 rounded-full border border-red-500/50 bg-red-500/20" />
                            <div className="h-3 w-3 rounded-full border border-yellow-500/50 bg-yellow-500/20" />
                            <div className="h-3 w-3 rounded-full border border-green-500/50 bg-green-500/20" />
                        </div>
                        <div className="flex items-center gap-2 rounded-full border border-white/5 bg-black/40 px-3 py-1.5 text-xs font-mono tracking-widest text-zinc-400">
                            <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                            IRS 2.0 KERNEL
                        </div>
                        <div className="w-12" />
                    </div>

                    {/* Content Grid */}
                    <div className="grid lg:grid-cols-[1.2fr_0.8fr]">
                        {/* Left: Visualization (Sandbox) */}
                        <div className="relative flex flex-col items-center justify-center overflow-hidden border-b border-white/10 bg-[radial-gradient(ellipse_at_center,rgba(6,182,212,0.08)_0%,transparent_70%)] p-8 lg:border-b-0 lg:border-r">
                            <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:24px_24px] opacity-20" />

                            <div className="relative z-10 w-full max-w-md space-y-6">
                                {[0, 1, 2].map((idx) => {
                                    // Node state logic
                                    const isNode2 = idx === 1;
                                    const isNode3 = idx === 2;
                                    
                                    let progressWidth = "40%";
                                    let loadWidth = "60%";
                                    let statusType = "normal"; // normal, warning, processing, success

                                    if (step === 0) {
                                        progressWidth = isNode2 ? "30%" : "50%";
                                        loadWidth = isNode2 ? "85%" : "45%";
                                        statusType = "normal";
                                    } else if (step === 1) {
                                        progressWidth = isNode2 ? "30%" : "60%";
                                        loadWidth = isNode2 ? "98%" : "50%";
                                        statusType = isNode2 ? "warning" : "normal";
                                    } else if (step === 2) {
                                        progressWidth = isNode2 ? "35%" : "65%";
                                        loadWidth = isNode2 ? "90%" : "65%";
                                        statusType = isNode2 || isNode3 ? "processing" : "normal";
                                    } else if (step === 3) {
                                        progressWidth = isNode2 ? "45%" : "70%";
                                        loadWidth = isNode2 ? "65%" : "70%";
                                        statusType = "success";
                                    }

                                    return (
                                        <motion.div
                                            key={idx}
                                            layout
                                            className={cn(
                                                "relative overflow-hidden rounded-2xl border bg-black/40 p-5 backdrop-blur-md transition-colors duration-700",
                                                statusType === "warning" ? "border-amber-500/30 bg-amber-500/5" :
                                                statusType === "processing" ? "border-purple-500/30 bg-purple-500/5" :
                                                statusType === "success" && isNode2 ? "border-emerald-500/30 bg-emerald-500/5" :
                                                "border-white/10"
                                            )}
                                        >
                                            {/* Status Badge */}
                                            <div className="mb-4 flex items-center justify-between">
                                                <div className="flex items-center gap-2 text-sm font-medium text-zinc-300">
                                                    <Workflow className="h-4 w-4 text-zinc-500" />
                                                    {isZh ? `关键路径节点 0${idx + 1}` : `Critical Path Node 0${idx + 1}`}
                                                </div>
                                                <AnimatePresence mode="wait">
                                                    {statusType === "warning" && (
                                                        <motion.div
                                                            key="warning"
                                                            initial={{ opacity: 0, scale: 0.8 }}
                                                            animate={{ opacity: 1, scale: 1 }}
                                                            exit={{ opacity: 0, scale: 0.8 }}
                                                            className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-400"
                                                        >
                                                            <AlertTriangle className="h-3 w-3" />
                                                            OVERLOAD
                                                        </motion.div>
                                                    )}
                                                    {statusType === "processing" && (
                                                        <motion.div
                                                            key="processing"
                                                            initial={{ opacity: 0, scale: 0.8 }}
                                                            animate={{ opacity: 1, scale: 1 }}
                                                            exit={{ opacity: 0, scale: 0.8 }}
                                                            className="flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-purple-400"
                                                        >
                                                            <Zap className="h-3 w-3 animate-pulse" />
                                                            REBALANCING
                                                        </motion.div>
                                                    )}
                                                    {statusType === "success" && isNode2 && (
                                                        <motion.div
                                                            key="success"
                                                            initial={{ opacity: 0, scale: 0.8 }}
                                                            animate={{ opacity: 1, scale: 1 }}
                                                            exit={{ opacity: 0, scale: 0.8 }}
                                                            className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-emerald-400"
                                                        >
                                                            <CheckCircle2 className="h-3 w-3" />
                                                            OPTIMIZED
                                                        </motion.div>
                                                    )}
                                                </AnimatePresence>
                                            </div>

                                            {/* Progress Bar */}
                                            <div className="space-y-1.5">
                                                <div className="flex justify-between text-[10px] text-zinc-500 uppercase tracking-widest">
                                                    <span>{isZh ? "完成度" : "Progress"}</span>
                                                    <span>{progressWidth}</span>
                                                </div>
                                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5">
                                                    <motion.div
                                                        animate={{ width: progressWidth }}
                                                        transition={{ duration: 1.5, ease: "easeInOut" }}
                                                        className="h-full rounded-full bg-cyan-400/50"
                                                    />
                                                </div>
                                            </div>

                                            {/* Resource Load Bar */}
                                            <div className="mt-3 space-y-1.5">
                                                <div className="flex justify-between text-[10px] text-zinc-500 uppercase tracking-widest">
                                                    <span>{isZh ? "资源负载" : "Resource Load"}</span>
                                                    <motion.span 
                                                        animate={{ color: statusType === "warning" ? "#f87171" : "#71717a" }}
                                                    >
                                                        {loadWidth}
                                                    </motion.span>
                                                </div>
                                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5">
                                                    <motion.div
                                                        animate={{
                                                            width: loadWidth,
                                                            backgroundColor: 
                                                                statusType === "warning" ? "#f59e0b" :
                                                                statusType === "processing" ? "#a855f7" :
                                                                statusType === "success" ? "#10b981" :
                                                                "#22d3ee",
                                                        }}
                                                        transition={{ duration: 1.5, ease: "easeInOut" }}
                                                        className="h-full rounded-full"
                                                    />
                                                </div>
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Right: Dispatch Logs */}
                        <div className="flex flex-col p-8">
                            <div className="mb-6 text-xs font-semibold tracking-[0.2em] text-zinc-500 uppercase">
                                {isZh ? "IRS 调度日志" : "IRS Dispatch Logs"}
                            </div>

                            <div className="relative ml-2 flex-1 space-y-6">
                                {/* Timeline Line */}
                                <div className="absolute bottom-2 left-[5px] top-2 w-[2px] bg-white/5" />

                                {steps.map((s, idx) => {
                                    const isPast = step >= idx;
                                    const isCurrent = step === idx;

                                    return (
                                        <motion.div
                                            key={idx}
                                            initial={{ opacity: 0, x: 20 }}
                                            animate={{
                                                opacity: isPast ? 1 : 0.3,
                                                x: isCurrent ? 0 : 0,
                                                scale: isCurrent ? 1.02 : 1,
                                            }}
                                            transition={{ duration: 0.4 }}
                                            className="relative pl-8"
                                        >
                                            {/* Dot */}
                                            <div className="absolute left-0 top-3 flex h-3 w-3 -translate-x-1/2 items-center justify-center">
                                                <motion.div
                                                    className={cn(
                                                        "h-2.5 w-2.5 rounded-full transition-all duration-500",
                                                        isPast ? s.indicator : "bg-zinc-800 border border-zinc-700"
                                                    )}
                                                />
                                                {isCurrent && (
                                                    <motion.div
                                                        layoutId="active-ring"
                                                        className={cn("absolute inset-[-4px] rounded-full border-2", s.border)}
                                                        transition={{ duration: 0.5 }}
                                                    />
                                                )}
                                            </div>

                                            {/* Card */}
                                            <div
                                                className={cn(
                                                    "rounded-2xl border p-4 transition-all duration-500",
                                                    isCurrent ? s.bg : "bg-transparent",
                                                    isCurrent ? s.border : "border-transparent"
                                                )}
                                            >
                                                <h4
                                                    className={cn(
                                                        "mb-2 text-sm font-semibold transition-colors duration-500",
                                                        isCurrent ? "text-white" : isPast ? "text-zinc-300" : "text-zinc-500"
                                                    )}
                                                >
                                                    {s.title}
                                                </h4>
                                                <p
                                                    className={cn(
                                                        "text-xs leading-relaxed transition-colors duration-500",
                                                        isCurrent ? "text-zinc-300" : "text-zinc-600"
                                                    )}
                                                >
                                                    {s.desc}
                                                </p>
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </motion.div>
            </div>
        </section>
    );
}
