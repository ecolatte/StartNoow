"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    ArrowRight,
    Bot,
    BrainCircuit,
    Building2,
    ChartNetwork,
    CircleDollarSign,
    ClipboardList,
    Code2,
    Gauge,
    Orbit,
    Radar,
    Scale,
    Sparkles,
    Users2,
    WandSparkles,
    Workflow,
} from "lucide-react";
import { useLanguage } from "@/components/marketing/language-provider";
import { featureHubContent } from "@/lib/i18n/feature-hub-content";
import { cn } from "@/lib/utils";
import { SectionPlaceholder } from "@/components/marketing/section-placeholder";
import { usePageVisibility } from "@/components/marketing/use-page-visibility";

const LAYER_ICONS = [Users2, Workflow, Building2];
const ROLE_ICONS = [Radar, BrainCircuit, Gauge];
const MEMBER_ICONS = [ClipboardList, Code2, Scale, CircleDollarSign];
const MEMBER_ACCENTS = [
    "border-sky-400/25 bg-sky-400/10 text-sky-100",
    "border-emerald-400/25 bg-emerald-400/10 text-emerald-100",
    "border-amber-400/25 bg-amber-400/10 text-amber-100",
    "border-rose-400/25 bg-rose-400/10 text-rose-100",
];
const IrsDemo = dynamic(
    () => import("@/components/marketing/irs-demo").then((mod) => mod.IrsDemo),
    {
        loading: () => <SectionPlaceholder className="h-[920px] bg-black" />,
    }
);

export function FeatureHubPage() {
    const { language } = useLanguage();
    const isPageVisible = usePageVisibility();
    const content = featureHubContent[language];
    const [activeLayer, setActiveLayer] = useState(0);
    const [activeModule, setActiveModule] = useState("irs-2-0");

    useEffect(() => {
        if (!isPageVisible || activeModule !== "irs-2-0") return;

        const timer = window.setInterval(() => {
            setActiveLayer((current) => (current + 1) % content.irs.board.layers.length);
        }, 3200);

        return () => window.clearInterval(timer);
    }, [activeModule, content.irs.board.layers.length, isPageVisible]);

    return (
        <div className="bg-black text-white">
            <div className="relative overflow-hidden">
                <div className="pointer-events-none absolute inset-0">
                    <div className="absolute left-[5%] top-[-5%] h-[30rem] w-[30rem] rounded-full bg-cyan-500/10 blur-[100px]" />
                    <div className="absolute right-[5%] top-[-5%] h-[30rem] w-[30rem] rounded-full bg-emerald-500/10 blur-[100px]" />
                    <div className="absolute left-1/2 top-[10rem] h-[40rem] w-[80%] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(14,116,144,0.15)_0%,rgba(6,78,59,0.1)_40%,rgba(0,0,0,0)_70%)] blur-[80px]" />
                    <div className="absolute inset-x-0 top-[15rem] h-[40rem] bg-linear-to-b from-transparent via-emerald-900/10 to-transparent blur-3xl" />
                    <div className="absolute inset-x-0 top-0 h-32 bg-linear-to-b from-black via-black/80 to-transparent z-10" />
                </div>

                <section className="relative pt-28 pb-12">
                    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                        <div className="mb-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                            <div className="max-w-3xl">
                                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-xs font-medium uppercase tracking-[0.24em] text-cyan-200">
                                    <Sparkles className="h-3.5 w-3.5" />
                                    {content.header.eyebrow}
                                </div>
                                <h1 className="text-[clamp(1.05rem,3.2vw,4rem)] font-semibold tracking-tight whitespace-nowrap text-white">
                                    {content.header.title}
                                </h1>
                                <p className="mt-5 max-w-3xl text-base leading-7 text-zinc-400 sm:text-lg">
                                    {content.header.subtitle}
                                </p>
                            </div>
                        </div>

                        <div
                            className="flex flex-wrap gap-3"
                            role="tablist"
                            aria-label={language === "cn" ? "功能模块" : "Feature modules"}
                        >
                            {content.tabs.map((tab) => {
                                const isActive = activeModule === tab.id;

                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        aria-controls={`${tab.id}-panel`}
                                        onClick={() => setActiveModule(tab.id)}
                                        className={cn(
                                            "group relative overflow-hidden rounded-2xl border px-5 py-4 text-left transition-colors",
                                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black",
                                            isActive
                                                ? "border-cyan-300/45 bg-cyan-300/10 shadow-[0_0_40px_rgba(34,211,238,0.12)]"
                                                : "border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/[0.08]"
                                        )}
                                    >
                                        <div
                                            className={cn(
                                                "absolute inset-0 bg-linear-to-r from-cyan-500/10 via-transparent to-emerald-500/10 transition-opacity duration-300",
                                                isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                                            )}
                                        />
                                        <div className="relative flex items-center gap-4">
                                            <div>
                                                <div className="text-sm font-semibold text-white">{tab.label}</div>
                                                <div className="text-xs text-zinc-400">{tab.description}</div>
                                            </div>
                                            <div
                                                className={cn(
                                                    "rounded-full border px-2.5 py-1 text-[11px] font-medium",
                                                    isActive
                                                        ? "border-cyan-300/45 bg-cyan-300/15 text-cyan-100"
                                                        : "border-cyan-400/30 bg-cyan-400/10 text-cyan-200"
                                                )}
                                            >
                                                {tab.state}
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}

                            <div
                                role="presentation"
                                className="inline-flex items-center rounded-2xl border border-dashed border-white/10 px-4 py-4 text-sm text-zinc-500"
                            >
                                {content.header.moreSoon}
                            </div>
                        </div>
                    </div>
                </section>

                {activeModule === "irs-2-0" && (
                    <>
                        <IrsDemo />

                        <section id="irs-2-0-panel" role="tabpanel" className="relative pb-20">
                            <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[1.05fr_1.2fr] lg:px-8">
                    <div className="rounded-[2rem] border border-white/10 bg-zinc-950/70 p-8 backdrop-blur-xl">
                        <div className="mb-4 inline-flex rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs uppercase tracking-[0.2em] text-zinc-300">
                            {content.irs.hero.eyebrow}
                        </div>
                        <h2 className="max-w-xl text-4xl font-semibold leading-tight text-white">
                            {content.irs.hero.title}
                        </h2>
                        <p className="mt-5 text-lg leading-8 text-zinc-300">
                            {content.irs.hero.subtitle}
                        </p>
                        <p className="mt-5 text-sm leading-7 text-zinc-400">
                            {content.irs.hero.description}
                        </p>

                        <div className="mt-8 space-y-3">
                            {content.irs.hero.highlights.map((highlight) => (
                                <div
                                    key={highlight}
                                    className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3"
                                >
                                    <div className="mt-1 h-2 w-2 rounded-full bg-cyan-300" />
                                    <p className="text-sm leading-6 text-zinc-200">{highlight}</p>
                                </div>
                            ))}
                        </div>
                    </div>

                    <motion.div
                        initial={{ opacity: 0, y: 24 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.7, ease: "easeOut" }}
                        className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-zinc-950/80 p-6 shadow-[0_0_80px_rgba(6,182,212,0.08)]"
                    >
                        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:24px_24px] opacity-20" />
                        <div className="relative">
                            <div className="mb-6 flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <h3 className="text-xl font-semibold text-white">{content.irs.board.title}</h3>
                                    <p className="mt-1 text-sm text-zinc-400">{content.irs.board.subtitle}</p>
                                </div>
                                <div className="inline-flex items-center rounded-full border border-cyan-400/25 bg-cyan-400/10 px-3 py-1.5 text-xs text-cyan-200">
                                    <Orbit className="mr-2 h-3.5 w-3.5" />
                                    {content.irs.board.actionTitle}
                                </div>
                            </div>

                            <div className="grid gap-4 md:grid-cols-3">
                                {content.irs.board.layers.map((layer, index) => {
                                    const Icon = LAYER_ICONS[index];
                                    const isActive = activeLayer === index;
                                    const width = 50 + index * 14;

                                    return (
                                        <motion.div
                                            key={layer.name}
                                            animate={{
                                                borderColor: isActive ? "rgba(103, 232, 249, 0.45)" : "rgba(255,255,255,0.08)",
                                                backgroundColor: isActive ? "rgba(14, 116, 144, 0.14)" : "rgba(255,255,255,0.03)",
                                                y: isActive ? -4 : 0,
                                            }}
                                            transition={{ duration: 0.35 }}
                                            className="rounded-3xl border p-5"
                                        >
                                            <div className="mb-5 flex items-center justify-between">
                                                <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
                                                    <Icon className={cn("h-5 w-5", isActive ? "text-cyan-200" : "text-zinc-400")} />
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                                                        {layer.metricLabel}
                                                    </div>
                                                    <div className="text-lg font-semibold text-white">{layer.metricValue}</div>
                                                </div>
                                            </div>

                                            <div className="mb-3 text-lg font-medium text-white">{layer.name}</div>
                                            <p className="min-h-[72px] text-sm leading-6 text-zinc-400">
                                                {layer.summary}
                                            </p>

                                            <div className="mt-5 space-y-3">
                                                <div className="h-1.5 rounded-full bg-white/[0.08]">
                                                    <motion.div
                                                        initial={{ width: 0 }}
                                                        whileInView={{ width: `${width}%` }}
                                                        viewport={{ once: true }}
                                                        transition={{ duration: 0.8, delay: index * 0.08 }}
                                                        className={cn(
                                                            "h-full rounded-full",
                                                            isActive ? "bg-linear-to-r from-cyan-300 to-emerald-300" : "bg-zinc-600"
                                                        )}
                                                    />
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    {layer.signals.map((signal, signalIndex) => (
                                                        <motion.div
                                                            key={signal}
                                                            animate={{
                                                                opacity: isActive ? [0.45, 1, 0.55] : 0.6,
                                                                scale: isActive ? [1, 1.03, 1] : 1,
                                                            }}
                                                            transition={{
                                                                duration: 2,
                                                                delay: signalIndex * 0.18,
                                                                repeat: Infinity,
                                                            }}
                                                            className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300"
                                                        >
                                                            {signal}
                                                        </motion.div>
                                                    ))}
                                                </div>
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>

                            <div className="mt-6 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                                <div className="rounded-3xl border border-white/10 bg-black/30 p-5">
                                    <div className="mb-3 flex items-center gap-2 text-sm font-medium text-white">
                                        <Radar className="h-4 w-4 text-cyan-300" />
                                        {content.irs.board.layers[activeLayer].name}
                                    </div>
                                    <AnimatePresence mode="wait">
                                        <motion.p
                                            key={content.irs.board.insights[activeLayer]}
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -10 }}
                                            className="text-sm leading-7 text-zinc-300"
                                        >
                                            {content.irs.board.insights[activeLayer]}
                                        </motion.p>
                                    </AnimatePresence>
                                </div>

                                <div className="rounded-3xl border border-white/10 bg-black/30 p-5">
                                    <div className="mb-4 flex items-center gap-2 text-sm font-medium text-white">
                                        <Bot className="h-4 w-4 text-emerald-300" />
                                        {content.irs.board.actionTitle}
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        {content.irs.board.actions.map((action, index) => (
                                            <motion.div
                                                key={action}
                                                animate={{ y: [0, -4, 0] }}
                                                transition={{ duration: 2.2, delay: index * 0.15, repeat: Infinity }}
                                                className="rounded-2xl border border-emerald-400/15 bg-emerald-400/10 px-3 py-3 text-center text-sm text-emerald-100"
                                            >
                                                {action}
                                            </motion.div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                            </div>
                        </section>
                    </>
                )}
            </div>

            {activeModule === "irs-2-0" && (
                <>
            <section className="py-20">
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                    <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
                        <div>
                            <div className="mb-4 text-xs uppercase tracking-[0.24em] text-zinc-500">
                                {content.irs.why.eyebrow}
                            </div>
                            <h2 className="text-3xl font-semibold text-white sm:text-4xl">
                                {content.irs.why.title}
                            </h2>
                        </div>
                        <div className="space-y-5">
                            {content.irs.why.paragraphs.map((paragraph) => (
                                <p key={paragraph} className="text-base leading-8 text-zinc-300">
                                    {paragraph}
                                </p>
                            ))}
                        </div>
                    </div>

                    <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                        {content.irs.why.questions.map((question, index) => (
                            <motion.div
                                key={question}
                                initial={{ opacity: 0, y: 18 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.06 }}
                                className="rounded-3xl border border-white/10 bg-zinc-950/70 p-5"
                            >
                                <div className="mb-6 text-xs uppercase tracking-[0.2em] text-zinc-500">
                                    0{index + 1}
                                </div>
                                <p className="text-sm leading-7 text-zinc-200">{question}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="py-20">
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                    <div className="mb-10 max-w-3xl">
                        <div className="mb-4 text-xs uppercase tracking-[0.24em] text-zinc-500">
                            {content.irs.upgrades.eyebrow}
                        </div>
                        <h2 className="text-3xl font-semibold text-white sm:text-4xl">
                            {content.irs.upgrades.title}
                        </h2>
                    </div>

                    <div className="grid gap-5 lg:grid-cols-2">
                        {content.irs.upgrades.items.map((item, index) => (
                            <motion.div
                                key={item.title}
                                initial={{ opacity: 0, y: 18 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.08 }}
                                className="rounded-[2rem] border border-white/10 bg-zinc-950/75 p-7"
                            >
                                <div className="mb-5 flex items-center justify-between">
                                    <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/10 p-3">
                                        <BrainCircuit className="h-5 w-5 text-cyan-200" />
                                    </div>
                                    <div className="text-xs uppercase tracking-[0.2em] text-zinc-500">
                                        Upgrade {index + 1}
                                    </div>
                                </div>
                                <h3 className="text-2xl font-semibold text-white">{item.title}</h3>
                                <p className="mt-4 text-sm leading-7 text-zinc-400">{item.description}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="py-20">
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                    <div className="mb-10 max-w-3xl">
                        <div className="mb-4 text-xs uppercase tracking-[0.24em] text-zinc-500">
                            {content.irs.roles.eyebrow}
                        </div>
                        <h2 className="text-3xl font-semibold text-white sm:text-4xl">
                            {content.irs.roles.title}
                        </h2>
                    </div>

                    <div className="grid gap-5 md:grid-cols-3">
                        {content.irs.roles.items.map((item, index) => {
                            const Icon = ROLE_ICONS[index];

                            return (
                                <motion.div
                                    key={item.title}
                                    initial={{ opacity: 0, y: 18 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={{ once: true }}
                                    transition={{ delay: index * 0.08 }}
                                    className="rounded-[2rem] border border-white/10 bg-zinc-950/75 p-6"
                                >
                                    <div className="mb-4 inline-flex rounded-2xl border border-white/10 bg-white/5 p-3">
                                        <Icon className="h-5 w-5 text-white" />
                                    </div>
                                    <h3 className="text-2xl font-semibold text-white">{item.title}</h3>
                                    <p className="mt-4 text-sm leading-7 text-zinc-400">{item.description}</p>
                                </motion.div>
                            );
                        })}
                    </div>
                </div>
            </section>

            <section className="py-20">
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                    <div className="overflow-hidden rounded-[2rem] border border-white/10 bg-zinc-950/80">
                        <div className="grid gap-0 lg:grid-cols-[0.95fr_1.05fr]">
                            <div className="border-b border-white/10 p-8 lg:border-b-0 lg:border-r">
                                <div className="mb-4 text-xs uppercase tracking-[0.24em] text-zinc-500">
                                    {content.irs.relationship.eyebrow}
                                </div>
                                <h2 className="text-3xl font-semibold text-white">
                                    {content.irs.relationship.title}
                                </h2>
                                <p className="mt-5 text-sm leading-7 text-zinc-400">
                                    {content.irs.relationship.description}
                                </p>

                                <div className="mt-8 grid gap-4 md:grid-cols-2">
                                    <div className="rounded-3xl border border-cyan-400/20 bg-cyan-400/10 p-5">
                                        <div className="mb-3 text-sm font-semibold text-cyan-100">
                                            {content.irs.relationship.irsTitle}
                                        </div>
                                        <div className="space-y-3">
                                            {content.irs.relationship.irsPoints.map((point) => (
                                                <div key={point} className="text-sm text-cyan-50/90">
                                                    {point}
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="rounded-3xl border border-emerald-400/20 bg-emerald-400/10 p-5">
                                        <div className="mb-3 text-sm font-semibold text-emerald-100">
                                            {content.irs.relationship.aiTitle}
                                        </div>
                                        <div className="space-y-3">
                                            {content.irs.relationship.aiPoints.map((point) => (
                                                <div key={point} className="text-sm text-emerald-50/90">
                                                    {point}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="relative p-8">
                                <div className="absolute left-0 top-0 h-full w-full bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.08),transparent_40%)]" />
                                <div className="relative flex h-full flex-col justify-center">
                                    <div className="mb-6 text-sm font-medium text-zinc-300">
                                        {language === "cn" ? "IRS 与智能成员结合之后，系统会逐步获得这些能力：" : "When IRS and smart members work together, the system gains these behaviors:"}
                                    </div>
                                    <div className="space-y-4">
                                        {content.irs.relationship.bridge.map((item, index) => (
                                            <motion.div
                                                key={item}
                                                initial={{ opacity: 0, x: -16 }}
                                                whileInView={{ opacity: 1, x: 0 }}
                                                viewport={{ once: true }}
                                                transition={{ delay: index * 0.08 }}
                                                className="flex items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.03] px-5 py-4"
                                            >
                                                <div className="rounded-full border border-white/10 bg-black/30 p-2">
                                                    <ArrowRight className="h-4 w-4 text-cyan-200" />
                                                </div>
                                                <div className="text-sm text-zinc-200">{item}</div>
                                            </motion.div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
                </>
            )}

            {activeModule === "smart-members" && (
                <section id="smart-members-panel" role="tabpanel" className="relative overflow-hidden py-24">
                    <div className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-white/10 to-transparent" />
                    <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:40px_40px] opacity-20" />
                    <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                        <div className="grid gap-10 lg:grid-cols-[0.82fr_1.18fr] lg:items-center">
                            <motion.div
                                initial={{ opacity: 0, y: 18 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                            >
                                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-medium uppercase tracking-[0.2em] text-emerald-200">
                                    <Bot className="h-3.5 w-3.5" />
                                    {content.smartMembers.hero.eyebrow}
                                </div>
                                <h2 className="text-3xl font-semibold leading-tight text-white sm:text-4xl">
                                    {content.smartMembers.hero.title}
                                </h2>
                                <p className="mt-5 text-base leading-8 text-zinc-300">
                                    {content.smartMembers.hero.subtitle}
                                </p>
                                <p className="mt-5 text-sm leading-7 text-zinc-400">
                                    {content.smartMembers.hero.description}
                                </p>
                            </motion.div>

                            <motion.div
                                initial={{ opacity: 0, y: 18 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: 0.08 }}
                                className="relative min-h-[360px] overflow-hidden rounded-[2rem] border border-white/10 bg-zinc-950/75 p-6 shadow-[0_0_80px_rgba(16,185,129,0.08)]"
                            >
                                <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_40%,rgba(34,211,238,0.16),transparent_32%),radial-gradient(circle_at_76%_58%,rgba(16,185,129,0.16),transparent_34%)]" />
                                <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:28px_28px] opacity-25" />
                                <div className="relative flex h-full min-h-[312px] flex-col">
                                    <div className="mb-6 flex items-center justify-between gap-4">
                                        <div>
                                            <div className="text-sm font-semibold text-white">
                                                {language === "cn" ? "人类员工与智能成员协同工作" : "Human and smart members working together"}
                                            </div>
                                            <div className="mt-1 text-xs text-zinc-500">
                                                {language === "cn" ? "任务、上下文和反馈在协作网络中流转" : "Tasks, context, and feedback move through one collaboration network"}
                                            </div>
                                        </div>
                                        <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/10 p-3">
                                            <ChartNetwork className="h-5 w-5 text-emerald-200" />
                                        </div>
                                    </div>

                                    <div className="relative flex flex-1 items-center justify-between gap-4">
                                        <div className="grid gap-4">
                                            {[0, 1, 2].map((item) => (
                                                <motion.div
                                                    key={item}
                                                    animate={{ y: [0, item === 1 ? 7 : -7, 0] }}
                                                    transition={{ duration: 3.2, delay: item * 0.25, repeat: Infinity }}
                                                    className="flex items-center gap-3 rounded-2xl border border-cyan-300/15 bg-cyan-300/10 px-4 py-3"
                                                >
                                                    <Users2 className="h-4 w-4 text-cyan-100" />
                                                    <span className="text-xs font-medium text-cyan-50">
                                                        {language === "cn" ? ["负责人", "产品", "运营"][item] : ["Owner", "Product", "Ops"][item]}
                                                    </span>
                                                </motion.div>
                                            ))}
                                        </div>

                                        <div className="absolute left-[28%] right-[28%] top-1/2 h-px -translate-y-1/2 bg-linear-to-r from-cyan-300/40 via-white/20 to-emerald-300/40" />
                                        {[0, 1, 2].map((item) => (
                                            <motion.div
                                                key={item}
                                                animate={{
                                                    left: ["31%", "64%"],
                                                    opacity: [0, 1, 0],
                                                    scale: [0.8, 1, 0.8],
                                                }}
                                                transition={{ duration: 2.4, delay: item * 0.55, repeat: Infinity }}
                                                className="absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-cyan-200 shadow-[0_0_18px_rgba(103,232,249,0.8)]"
                                            />
                                        ))}

                                        <motion.div
                                            animate={{ scale: [1, 1.04, 1] }}
                                            transition={{ duration: 3, repeat: Infinity }}
                                            className="z-10 flex h-28 w-28 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/70 shadow-[0_0_50px_rgba(16,185,129,0.22)]"
                                        >
                                            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-emerald-300/35 bg-emerald-300/10">
                                                <Bot className="h-9 w-9 text-emerald-100" />
                                            </div>
                                        </motion.div>

                                        <div className="grid gap-4">
                                            {content.smartMembers.roles.map((member, index) => {
                                                const Icon = MEMBER_ICONS[index];

                                                return (
                                                    <motion.div
                                                        key={member.name}
                                                        animate={{ y: [0, index % 2 === 0 ? -6 : 6, 0] }}
                                                        transition={{ duration: 3.4, delay: index * 0.2, repeat: Infinity }}
                                                        className="flex items-center gap-3 rounded-2xl border border-emerald-300/15 bg-emerald-300/10 px-4 py-3"
                                                    >
                                                        <Icon className="h-4 w-4 text-emerald-100" />
                                                        <span className="text-xs font-medium text-emerald-50">{member.name}</span>
                                                    </motion.div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        </div>

                        <div className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                            {content.smartMembers.roles.map((member, index) => {
                                const Icon = MEMBER_ICONS[index];
                                const accent = MEMBER_ACCENTS[index];

                                return (
                                    <motion.div
                                        key={member.name}
                                        initial={{ opacity: 0, y: 18 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        viewport={{ once: true }}
                                        transition={{ delay: index * 0.08 }}
                                        className="group flex min-h-[360px] flex-col rounded-[2rem] border border-white/10 bg-zinc-950/75 p-6 transition-colors hover:border-white/20 hover:bg-zinc-900/80"
                                    >
                                        <div className="mb-5 flex items-center justify-between gap-4">
                                            <div className={cn("rounded-2xl border p-3", accent)}>
                                                <Icon className="h-5 w-5" />
                                            </div>
                                            <div className="text-xs uppercase tracking-[0.2em] text-zinc-500">
                                                0{index + 1}
                                            </div>
                                        </div>
                                        <h3 className="text-2xl font-semibold text-white">{member.name}</h3>
                                        <p className="mt-4 text-sm leading-7 text-zinc-400">
                                            {member.description}
                                        </p>
                                        <div className="mt-auto flex flex-wrap gap-2 pt-5">
                                            {member.skills.map((skill) => (
                                                <span
                                                    key={skill}
                                                    className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-zinc-300"
                                                >
                                                    {skill}
                                                </span>
                                            ))}
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </div>

                        <motion.div
                            initial={{ opacity: 0, y: 18 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.08 }}
                            className="mt-10 rounded-[2rem] border border-emerald-400/20 bg-linear-to-br from-emerald-400/10 via-zinc-950 to-cyan-400/10 p-7"
                        >
                            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3 py-1 text-xs uppercase tracking-[0.2em] text-emerald-100">
                                <WandSparkles className="h-3.5 w-3.5" />
                                {content.smartMembers.upcoming.eyebrow}
                            </div>
                            <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
                                <div>
                                    <h3 className="text-3xl font-semibold leading-tight text-white">
                                        {content.smartMembers.upcoming.title}
                                    </h3>
                                    <p className="mt-5 text-sm leading-7 text-zinc-300">
                                        {content.smartMembers.upcoming.description}
                                    </p>
                                    <div className="mt-6 rounded-2xl border border-cyan-400/20 bg-cyan-400/10 px-5 py-4 text-sm leading-7 text-cyan-50">
                                        {content.smartMembers.upcoming.note}
                                    </div>
                                </div>
                                <div className="grid gap-3">
                                    {content.smartMembers.upcoming.steps.map((step, index) => (
                                        <div
                                            key={step}
                                            className="flex items-start gap-3 rounded-2xl border border-white/10 bg-black/20 px-4 py-3"
                                        >
                                            <div className="mt-1 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-100">
                                                {index + 1}
                                            </div>
                                            <p className="text-sm leading-6 text-zinc-200">{step}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </motion.div>
                    </div>
                </section>
            )}

            {activeModule === "irs-2-0" && (
                <section className="pb-24 pt-20">
                <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                    <div className="grid gap-8 lg:grid-cols-[1fr_0.9fr]">
                        <div>
                            <div className="mb-4 text-xs uppercase tracking-[0.24em] text-zinc-500">
                                {content.irs.significance.eyebrow}
                            </div>
                            <h2 className="text-3xl font-semibold text-white sm:text-4xl">
                                {content.irs.significance.title}
                            </h2>
                            <div className="mt-6 space-y-5">
                                {content.irs.significance.paragraphs.map((paragraph) => (
                                    <p key={paragraph} className="text-base leading-8 text-zinc-300">
                                        {paragraph}
                                    </p>
                                ))}
                            </div>
                        </div>

                        <div className="rounded-[2rem] border border-white/10 bg-zinc-950/80 p-7">
                            <div className="space-y-4">
                                {content.irs.significance.bullets.map((bullet, index) => (
                                    <motion.div
                                        key={bullet}
                                        initial={{ opacity: 0, y: 16 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        viewport={{ once: true }}
                                        transition={{ delay: index * 0.08 }}
                                        className="rounded-3xl border border-white/10 bg-white/[0.03] px-5 py-4 text-sm leading-7 text-zinc-200"
                                    >
                                        {bullet}
                                    </motion.div>
                                ))}
                            </div>

                            <div className="mt-8 rounded-[1.75rem] border border-cyan-400/15 bg-linear-to-br from-cyan-400/10 to-emerald-400/10 p-6">
                                <h3 className="text-2xl font-semibold text-white">
                                    {content.irs.cta.title}
                                </h3>
                                <p className="mt-4 text-sm leading-7 text-zinc-300">
                                    {content.irs.cta.description}
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
                </section>
            )}
        </div>
    );
}
