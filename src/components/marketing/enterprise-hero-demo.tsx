"use client";

import { animate, AnimatePresence, motion, useMotionValue, useTransform } from "framer-motion";
import { ArrowUp, Check, ClipboardList, ContactRound, Link2, LoaderCircle, MessagesSquare, Sparkles, Wallet } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { EnterpriseDemoResult, type EnterpriseDemoCopy } from "./enterprise-demo-results";
import { usePageVisibility } from "./use-page-visibility";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const scenes = [
    { id: "project", icon: ClipboardList, color: "bg-sky-400/12 text-sky-300" },
    { id: "customer", icon: ContactRound, color: "bg-violet-400/12 text-violet-300" },
    { id: "finance", icon: Wallet, color: "bg-emerald-400/12 text-emerald-300" },
] as const;

const cues = [
    { name: "typing", duration: 1640 },
    { name: "sent", duration: 460 },
    { name: "working", duration: 1390 },
    { name: "result", duration: 1330 },
    { name: "reply", duration: 2480 },
] as const;
const TYPING_SECONDS = (cues[0].duration - 160) / 1000;
const reveal = { duration: 0.32, ease: "easeOut" } as const;

function subscribeToReducedMotion(onChange: () => void) {
    const preference = window.matchMedia(REDUCED_MOTION_QUERY);
    preference.addEventListener("change", onChange);
    return () => preference.removeEventListener("change", onChange);
}

function DemoPrompt({ prompt, user, typing, playing }: {
    prompt: string;
    user: string;
    typing: boolean;
    playing: boolean;
}) {
    const character = useMotionValue(0);
    const visibleText = useTransform(character, (value) => prompt.slice(0, Math.floor(value)));

    useEffect(() => {
        if (!typing || !playing) return;

        const typingAnimation = animate(character, prompt.length, { duration: TYPING_SECONDS, ease: "linear" });
        return () => typingAnimation.stop();
    }, [character, playing, prompt, typing]);

    return (
        <div className="flex flex-row-reverse items-start gap-2.5 sm:gap-3">
            <span className="flex h-8 shrink-0 items-center rounded-md border border-white/10 bg-white/5 px-2 text-xs font-medium text-slate-300">
                {user}
            </span>
            <motion.div
                initial={false}
                animate={{
                    y: typing ? 0 : -3,
                    borderColor: typing ? "rgba(158, 173, 252, 0.42)" : "rgba(158, 173, 252, 0.19)",
                    backgroundColor: typing ? "#141b2c" : "#1b2235",
                }}
                transition={reveal}
                className="flex w-full max-w-[34rem] min-w-0 items-center gap-2.5 rounded-xl rounded-tr-sm border px-3 py-2.5 text-sm leading-6 text-slate-100 sm:min-h-15 sm:gap-3 sm:px-4 sm:py-3 sm:text-[15px]"
            >
                <div className="relative min-w-0 flex-1">
                    <p aria-hidden={typing} className={cn("text-pretty", typing && "invisible")}>{prompt}</p>
                    {typing && (
                        <>
                            <span className="sr-only">{prompt}</span>
                            <span aria-hidden="true" className="absolute inset-0">
                                <motion.span>{visibleText}</motion.span>
                                <span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 rounded-full bg-indigo-300" />
                            </span>
                        </>
                    )}
                </div>
                <motion.span
                    aria-hidden="true"
                    initial={false}
                    animate={{ scale: typing ? 1 : 0.9, opacity: typing ? 1 : 0.58 }}
                    transition={reveal}
                    className="grid size-7 shrink-0 place-items-center rounded-md bg-indigo-400/20 text-indigo-200"
                >
                    {typing ? <ArrowUp className="size-4" /> : <Check className="size-4" />}
                </motion.span>
            </motion.div>
        </div>
    );
}

export function EnterpriseHeroDemo({ copy }: { copy: EnterpriseDemoCopy }) {
    const [playback, setPlayback] = useState({ scene: 0, cue: 0 });
    const pageVisible = usePageVisibility();
    const reduceMotion = useSyncExternalStore(
        subscribeToReducedMotion,
        () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
        () => false,
    );
    const playing = pageVisible && !reduceMotion;
    const active = scenes[playback.scene];
    const cue = cues[playback.cue];
    const scene = copy.scenes[active.id];
    const ProductIcon = active.icon;
    const typing = cue.name === "typing";
    const showCall = !typing && cue.name !== "sent";
    const complete = cue.name === "result" || cue.name === "reply";
    const showReply = cue.name === "reply";

    useEffect(() => {
        if (!playing) return;

        const timer = window.setTimeout(() => {
            setPlayback((current) => {
                if (current.cue < cues.length - 1) {
                    return { ...current, cue: current.cue + 1 };
                }

                return { scene: (current.scene + 1) % scenes.length, cue: 0 };
            });
        }, cue.duration);

        return () => window.clearTimeout(timer);
    }, [cue.duration, playback, playing]);

    return (
        <figure className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#2a3041] bg-[#0d1017] shadow-[0_24px_85px_-36px_rgba(69,88,200,0.36)] lg:min-h-[clamp(34rem,75svh,42rem)]">
            <figcaption className="flex min-h-15 items-center justify-between gap-2 border-b border-white/8 bg-[#151924] px-3.5 py-2.5 sm:px-5 lg:min-h-17 lg:px-7">
                <span className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <MessagesSquare aria-hidden="true" className="size-4 shrink-0 text-indigo-300" />
                    <span>
                        <span className="block text-sm leading-5 font-semibold text-zinc-100">{copy.title}</span>
                        <span className="block text-[11px] leading-4 text-slate-400">
                            {copy.dataNotice}
                            {!reduceMotion && <> · {scene.label}</>}
                        </span>
                    </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-indigo-300/15 bg-indigo-400/8 px-2 py-1.5 text-[11px] font-medium text-indigo-200 sm:px-2.5 sm:text-xs">
                    <Link2 aria-hidden="true" className="size-3.5" />
                    StartNoow Connect
                </span>
            </figcaption>
            {reduceMotion ? (
                <ul className="grid flex-1 content-center gap-3 p-4 sm:p-6 lg:gap-4 lg:p-7">
                    {scenes.map(({ id, icon: Icon, color }) => (
                        <li key={id} className="rounded-xl border border-[#283145] bg-[#151b28] px-4 py-3.5 sm:px-5 sm:py-4">
                            <p className="flex items-center gap-2.5 text-sm font-semibold text-slate-100">
                                <span className={cn("grid size-7 shrink-0 place-items-center rounded-md", color)}>
                                    <Icon aria-hidden="true" className="size-4" />
                                </span>
                                {copy.scenes[id].label}
                            </p>
                            <p className="mt-2 text-sm leading-6 text-slate-300">{copy.scenes[id].reply}</p>
                        </li>
                    ))}
                </ul>
            ) : (
                <div className="grid flex-1">
                    <AnimatePresence initial={false}>
                        <motion.div
                            key={active.id}
                            data-scene={active.id}
                            data-cue={cue.name}
                            initial={{ opacity: 0, x: 12 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -12 }}
                            transition={reveal}
                            className="col-start-1 row-start-1 flex min-w-0 flex-col justify-center gap-4 px-3.5 py-4 sm:gap-5 sm:px-5 sm:py-6 lg:gap-6 lg:px-7 lg:py-7"
                        >
                            <DemoPrompt prompt={scene.prompt} user={copy.user} typing={typing} playing={playing} />
                            <div className="grid min-w-0 gap-3 sm:grid-cols-[2.125rem_minmax(0,1fr)] sm:gap-x-3">
                                <motion.div
                                    aria-hidden={typing}
                                    initial={false}
                                    animate={{ opacity: typing ? 0 : 1, y: typing ? 6 : 0 }}
                                    transition={reveal}
                                    className="flex h-8 items-center gap-2.5 text-sm font-semibold text-indigo-200 sm:col-span-2"
                                >
                                    <span className="grid size-8 place-items-center rounded-md border border-indigo-300/20 bg-indigo-400/10">
                                        <Sparkles aria-hidden="true" className="size-4" />
                                    </span>
                                    Agent
                                </motion.div>

                                <motion.article
                                    aria-hidden={!showCall}
                                    initial={false}
                                    animate={{ opacity: showCall ? 1 : 0, y: showCall ? 0 : 12, scale: showCall ? 1 : 0.984 }}
                                    transition={reveal}
                                    className="min-h-64 min-w-0 rounded-xl border border-[#283145] bg-[#151b28] px-3.5 py-4 sm:col-start-2 sm:px-5 sm:py-5"
                                >
                                    <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                                        <p className="flex min-w-0 items-center gap-2.5 text-xs font-medium text-slate-300 sm:text-sm">
                                            <span className={cn("grid size-8 shrink-0 place-items-center rounded-md", active.color)}>
                                                <ProductIcon aria-hidden="true" className="size-4" />
                                            </span>
                                            {scene.product}
                                        </p>
                                        <AnimatePresence initial={false} mode="wait">
                                            <motion.span
                                                key={complete ? "complete" : "working"}
                                                initial={{ opacity: 0, y: 3 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: -3 }}
                                                transition={{ duration: 0.14 }}
                                                className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs font-medium", complete ? "text-emerald-200" : "text-indigo-200")}
                                            >
                                                {complete ? <Check aria-hidden="true" className="size-3.5" /> : (
                                                    <LoaderCircle aria-hidden="true" className={cn("size-3.5", showCall && "animate-spin")} />
                                                )}
                                                {complete ? scene.action : scene.activity}
                                            </motion.span>
                                        </AnimatePresence>
                                    </header>
                                    <h2 className="mt-3 text-base leading-6 font-semibold text-zinc-100 sm:text-lg">
                                        {scene.result}
                                    </h2>
                                    <EnterpriseDemoResult id={active.id} copy={copy.scenes} complete={complete} />
                                </motion.article>
                                <motion.p
                                    aria-hidden={!showReply}
                                    initial={false}
                                    animate={{ opacity: showReply ? 1 : 0, y: showReply ? 0 : 8 }}
                                    transition={reveal}
                                    className="min-h-15 rounded-r-lg border-l-2 border-indigo-400/45 bg-indigo-400/5 px-3 py-2.5 text-sm leading-6 text-slate-200 sm:col-start-2 sm:px-4 sm:py-3 sm:text-[15px]"
                                >
                                    {scene.reply}
                                </motion.p>
                            </div>
                        </motion.div>
                    </AnimatePresence>
                </div>
            )}
        </figure>
    );
}
