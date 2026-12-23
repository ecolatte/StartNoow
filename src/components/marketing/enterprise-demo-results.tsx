import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { CalendarDays, Check } from "lucide-react";
import { useEffect } from "react";
import type { content } from "@/lib/i18n/content";
import { cn } from "@/lib/utils";

export type EnterpriseDemoCopy = (typeof content)["cn"]["hero"]["demo"];
type SceneCopy = EnterpriseDemoCopy["scenes"];

const RECEIVED = 84000;
const PAID = 26800;
const amountFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function ProjectResult({ copy, complete }: { copy: SceneCopy["project"]; complete: boolean }) {
    const completed = complete ? 2 : 1;

    return (
        <>
            <div className="mt-3 flex items-center gap-3">
                <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-700/60">
                    <motion.div
                        initial={false}
                        animate={{ scaleX: completed / copy.tasks.length }}
                        transition={{ duration: 0.62, ease: "easeOut" }}
                        className="h-full origin-left rounded-full bg-linear-to-r from-sky-400 to-indigo-400"
                    />
                </div>
                <p className="shrink-0 text-xs text-slate-300">
                    <span className="font-mono text-sky-200">{completed}/{copy.tasks.length}</span> {copy.progress}
                </p>
            </div>
            <ul className="mt-3 space-y-0.5">
                {copy.tasks.map((task, index) => {
                    const done = index < completed;

                    return (
                        <li key={task} className={cn(
                            "flex min-h-8 items-center gap-2 rounded-md px-2.5 text-sm text-slate-200 transition-colors duration-300",
                            index === 1 && "bg-sky-400/8",
                            index === 1 && complete && "bg-emerald-400/10",
                        )}>
                            <span aria-hidden="true" className={cn(
                                "relative grid size-4 shrink-0 place-items-center rounded-sm border transition-colors duration-300",
                                done ? "border-emerald-300/45 bg-emerald-400/20 text-emerald-200" : "border-slate-600/80",
                            )}>
                                {done && (
                                    <motion.span
                                        initial={index === 1 ? { opacity: 0, scale: 0.25 } : false}
                                        animate={{ opacity: 1, scale: 1 }}
                                        transition={{ type: "spring", stiffness: 420, damping: 20 }}
                                    >
                                        <Check className="size-3" />
                                    </motion.span>
                                )}
                            </span>
                            <span className="min-w-0 flex-1 leading-5">{task}</span>
                            <span className={cn("shrink-0 text-xs", done ? "text-emerald-200" : "text-slate-400")}>
                                {done ? copy.done : copy.pending}
                            </span>
                        </li>
                    );
                })}
            </ul>
        </>
    );
}

function CustomerResult({ copy, complete }: { copy: SceneCopy["customer"]; complete: boolean }) {
    return (
        <div className="relative mt-4">
            <motion.span
                aria-hidden="true"
                initial={false}
                animate={{ scaleY: complete ? 1 : 0 }}
                transition={{ duration: 0.38, ease: "easeOut" }}
                className="absolute top-3.5 left-3.5 h-16 w-px origin-top bg-linear-to-b from-violet-500/50 to-violet-300/80"
            />
            <ol className="relative grid gap-3">
                <li className="grid grid-cols-[1.875rem_minmax(0,1fr)] items-start gap-2.5">
                    <span aria-hidden="true" className="grid size-7 place-items-center rounded-md border border-violet-300/20 bg-[#25213a] text-violet-200">
                        <Check className="size-3.5" />
                    </span>
                    <div>
                        <p className="text-xs text-slate-400">{copy.latest}</p>
                        <p className="mt-0.5 text-sm leading-5 text-slate-200">{copy.contact}</p>
                    </div>
                </li>
                <motion.li
                    aria-hidden={!complete}
                    initial={false}
                    animate={{ opacity: complete ? 1 : 0, y: complete ? 0 : 7 }}
                    transition={{ duration: 0.32, delay: complete ? 0.22 : 0, ease: "easeOut" }}
                    className="grid grid-cols-[1.875rem_minmax(0,1fr)] items-center gap-2.5"
                >
                    <span aria-hidden="true" className="grid size-7 place-items-center rounded-md border border-violet-300/30 bg-[#2f2549] text-violet-200">
                        <CalendarDays className="size-3.5" />
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-violet-300/15 bg-violet-400/8 px-3 py-2.5">
                        <div>
                            <p className="text-xs text-violet-200">{copy.followUp}</p>
                            <p className="mt-0.5 text-sm leading-5 text-slate-200">{copy.topic}</p>
                        </div>
                        <p className="text-sm font-semibold whitespace-nowrap text-violet-100 tabular-nums">{copy.time}</p>
                    </div>
                </motion.li>
            </ol>
        </div>
    );
}

function AnimatedAmount({ amount, currency, complete, delay = 0 }: {
    amount: number;
    currency: string;
    complete: boolean;
    delay?: number;
}) {
    const value = useMotionValue(0);
    const display = useTransform(value, (current) => currency + amountFormat.format(current));

    useEffect(() => {
        if (!complete) return;

        const animation = animate(value, amount, { duration: 0.82, delay, ease: "easeOut" });
        return () => animation.stop();
    }, [amount, complete, delay, value]);

    return complete ? (
        <>
            <span className="sr-only">{currency}{amountFormat.format(amount)}</span>
            <motion.span aria-hidden="true">{display}</motion.span>
        </>
    ) : <span>—</span>;
}

function FinanceResult({ copy, complete }: { copy: SceneCopy["finance"]; complete: boolean }) {
    const lines = [
        { label: copy.received, amount: RECEIVED, color: "bg-sky-400", delay: 0 },
        { label: copy.paid, amount: PAID, color: "bg-violet-400", delay: 0.13 },
    ];

    return (
        <dl className="mt-3 grid gap-2.5">
            {lines.map(({ label, amount, color, delay }) => (
                <div key={label} className="relative flex items-center justify-between gap-3 pb-2.5">
                    <dt className="text-xs text-slate-300">{label}</dt>
                    <dd className="font-mono text-sm text-slate-100 tabular-nums">
                        <AnimatedAmount amount={amount} currency={copy.currency} complete={complete} delay={delay} />
                        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 block h-1.5 overflow-hidden rounded-full bg-slate-700/60">
                            <motion.span
                                initial={false}
                                animate={{ scaleX: complete ? amount / RECEIVED : 0 }}
                                transition={{ duration: 0.82, delay, ease: "easeOut" }}
                                className={cn("block h-full origin-left rounded-full", color)}
                            />
                        </span>
                    </dd>
                </div>
            ))}
            <div className="mt-1 flex items-center justify-between gap-3 border-t border-white/8 pt-2.5">
                <dt className="text-sm font-medium text-slate-200">{copy.net}</dt>
                <dd className="font-mono text-lg font-semibold text-emerald-200 tabular-nums sm:text-xl">
                    <AnimatedAmount amount={RECEIVED - PAID} currency={copy.currency} complete={complete} delay={0.25} />
                </dd>
            </div>
        </dl>
    );
}

export function EnterpriseDemoResult({ id, copy, complete }: {
    id: keyof SceneCopy;
    copy: SceneCopy;
    complete: boolean;
}) {
    if (id === "project") return <ProjectResult copy={copy.project} complete={complete} />;
    if (id === "customer") return <CustomerResult copy={copy.customer} complete={complete} />;
    return <FinanceResult copy={copy.finance} complete={complete} />;
}
