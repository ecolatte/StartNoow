"use client";

import Link from "next/link";
import type { ComponentType, ReactNode } from "react";
import {
    BookOpenText,
    Building2,
    Calendar,
    CheckCircle2,
    ChevronRight,
    FileText,
    FolderKanban,
    HelpCircle,
    LifeBuoy,
    Rocket,
    Sparkles,
    Users,
    Wallet,
} from "lucide-react";
import { useLanguage } from "@/components/marketing/language-provider";
import { cn } from "@/lib/utils";

type HelpPageKey = "gettingStarted" | "features" | "faq";

const PAGE_ROUTES: Record<HelpPageKey, string> = {
    gettingStarted: "/help/getting-started",
    features: "/help/features",
    faq: "/help/faq",
};

const ICONS = {
    building: Building2,
    rocket: Rocket,
    sparkles: Sparkles,
    project: FolderKanban,
    document: FileText,
    calendar: Calendar,
    users: Users,
} as const;

const MAILTO_SUPPORT = "mailto:support@startnoow.com?subject=StartNoow%20Support";

function ActionLink({
    href,
    label,
    className,
}: {
    href: string;
    label: string;
    className?: string;
}) {
    if (href.startsWith("mailto:")) {
        return (
            <a href={href} className={className}>
                {label}
            </a>
        );
    }

    return (
        <Link href={href} className={className}>
            {label}
        </Link>
    );
}

function HelpSection({
    id,
    title,
    description,
    children,
}: {
    id: string;
    title: string;
    description?: string;
    children: ReactNode;
}) {
    return (
        <section id={id} className="scroll-mt-28 space-y-6">
            <div className="space-y-2">
                <h2 className="text-2xl font-semibold text-white">{title}</h2>
                {description ? <p className="max-w-2xl text-sm leading-7 text-zinc-400">{description}</p> : null}
            </div>
            {children}
        </section>
    );
}

function SectionAnchor({
    href,
    label,
}: {
    href: string;
    label: string;
}) {
    return (
        <a
            href={href}
            className="group flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-zinc-300 transition-colors hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
        >
            <span>{label}</span>
            <ChevronRight className="h-4 w-4 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-300" />
        </a>
    );
}

export function HelpCenterPage({ pageKey }: { pageKey: HelpPageKey }) {
    const { t } = useLanguage();
    const gettingStartedPage = t.help.pages.gettingStarted;
    const featuresPage = t.help.pages.features;
    const faqPage = t.help.pages.faq;
    const page = t.help.pages[pageKey];

    const pageLinks: Array<{
        key: HelpPageKey;
        title: string;
        description: string;
        href: string;
        icon: ComponentType<{ className?: string }>;
    }> = [
        {
            key: "gettingStarted",
            title: t.help.navigation.gettingStarted.title,
            description: t.help.navigation.gettingStarted.description,
            href: PAGE_ROUTES.gettingStarted,
            icon: Rocket,
        },
        {
            key: "features",
            title: t.help.navigation.features.title,
            description: t.help.navigation.features.description,
            href: PAGE_ROUTES.features,
            icon: BookOpenText,
        },
        {
            key: "faq",
            title: t.help.navigation.faq.title,
            description: t.help.navigation.faq.description,
            href: PAGE_ROUTES.faq,
            icon: HelpCircle,
        },
    ];

    const quickActions = [
        { href: "/login", label: t.help.actions.openProduct },
        { href: "/changelog", label: t.help.actions.changelog },
        { href: MAILTO_SUPPORT, label: t.help.actions.support },
    ];

    const sectionAnchors =
        pageKey === "gettingStarted"
            ? [
                { id: "checklist", label: gettingStartedPage.checklist.title },
                { id: "journeys", label: gettingStartedPage.journeys.title },
                { id: "principles", label: gettingStartedPage.principles.title },
            ]
            : pageKey === "features"
                ? [
                    { id: "modules", label: featuresPage.modules.title },
                    { id: "playbooks", label: featuresPage.playbooks.title },
                ]
                : faqPage.categories.map((category, index) => ({
                    id: `faq-${index}`,
                    label: category.title,
                }));

    return (
        <div className="relative min-h-screen overflow-hidden bg-black pt-24 pb-20">
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(59,130,246,0.18),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(16,185,129,0.14),transparent_26%)]" />
                <div className="absolute inset-0 opacity-[0.08] [background-image:linear-gradient(rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:36px_36px]" />
            </div>

            <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
                    <main className="space-y-14">
                        <section className="space-y-8">
                            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs uppercase tracking-[0.24em] text-zinc-400">
                                <span className="h-2 w-2 rounded-full bg-blue-400" />
                                {page.tag}
                            </div>

                            <div className="space-y-4">
                                <h1 className="max-w-3xl text-4xl font-bold leading-tight text-white sm:text-5xl">
                                    {page.title}
                                </h1>
                                <p className="max-w-2xl text-base leading-8 text-zinc-400 sm:text-lg">
                                    {page.subtitle}
                                </p>
                            </div>

                            <div className="rounded-3xl bg-white/[0.03] p-5">
                                <div className="mb-4 text-xs uppercase tracking-[0.24em] text-zinc-500">
                                    {t.help.contents}
                                </div>
                                <div className="space-y-3">
                                    {sectionAnchors.map((section) => (
                                        <SectionAnchor key={section.id} href={`#${section.id}`} label={section.label} />
                                    ))}
                                </div>
                            </div>
                        </section>

                        {pageKey === "gettingStarted" ? (
                            <>
                                <HelpSection
                                    id="checklist"
                                    title={gettingStartedPage.checklist.title}
                                    description={gettingStartedPage.checklist.description}
                                >
                                    <div className="grid gap-4 md:grid-cols-3">
                                        {gettingStartedPage.checklist.items.map((item) => {
                                            const Icon = ICONS[item.icon];
                                            return (
                                                <div
                                                    key={item.title}
                                                    className="rounded-3xl border border-white/10 bg-zinc-950/70 p-6 shadow-[0_20px_80px_rgba(0,0,0,0.28)]"
                                                >
                                                    <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-500/20 bg-blue-500/10">
                                                        <Icon className="h-5 w-5 text-blue-300" />
                                                    </div>
                                                    <div className="space-y-3">
                                                        <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                                                        <p className="text-sm leading-7 text-zinc-400">{item.description}</p>
                                                        <ActionLink
                                                            href={item.href}
                                                            label={item.cta}
                                                            className="inline-flex items-center gap-2 text-sm font-medium text-blue-300 transition-colors hover:text-blue-200"
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </HelpSection>

                                <HelpSection
                                    id="journeys"
                                    title={gettingStartedPage.journeys.title}
                                    description={gettingStartedPage.journeys.description}
                                >
                                    <div className="grid gap-4 md:grid-cols-2">
                                        {gettingStartedPage.journeys.items.map((item) => {
                                            const Icon = ICONS[item.icon];
                                            return (
                                                <div
                                                    key={item.title}
                                                    className="rounded-3xl border border-white/10 bg-white/[0.03] p-6"
                                                >
                                                    <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10">
                                                        <Icon className="h-5 w-5 text-emerald-300" />
                                                    </div>
                                                    <div className="space-y-4">
                                                        <div className="space-y-2">
                                                            <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                                                            <p className="text-sm leading-7 text-zinc-400">{item.description}</p>
                                                        </div>
                                                        <div className="space-y-3 rounded-2xl border border-white/10 bg-black/20 p-4">
                                                            <div className="space-y-1">
                                                                <div className="text-xs uppercase tracking-[0.24em] text-zinc-500">
                                                                    {t.help.labels.bestFor}
                                                                </div>
                                                                <div className="text-sm text-zinc-300">{item.bestFor}</div>
                                                            </div>
                                                            <div className="space-y-1">
                                                                <div className="text-xs uppercase tracking-[0.24em] text-zinc-500">
                                                                    {t.help.labels.entry}
                                                                </div>
                                                                <div className="text-sm text-zinc-300">{item.entry}</div>
                                                            </div>
                                                        </div>
                                                        <ActionLink
                                                            href={item.href}
                                                            label={item.cta}
                                                            className="inline-flex items-center gap-2 text-sm font-medium text-emerald-300 transition-colors hover:text-emerald-200"
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </HelpSection>

                                <HelpSection id="principles" title={gettingStartedPage.principles.title}>
                                    <div className="space-y-4">
                                        {gettingStartedPage.principles.items.map((item) => (
                                            <div
                                                key={item}
                                                className="flex gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-5"
                                            >
                                                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                                                <p className="text-sm leading-7 text-zinc-300">{item}</p>
                                            </div>
                                        ))}
                                    </div>
                                </HelpSection>
                            </>
                        ) : null}

                        {pageKey === "features" ? (
                            <>
                                <HelpSection
                                    id="modules"
                                    title={featuresPage.modules.title}
                                    description={featuresPage.modules.description}
                                >
                                    <div className="grid gap-4 md:grid-cols-2">
                                        {featuresPage.modules.items.map((item) => {
                                            const Icon = ICONS[item.icon];
                                            return (
                                                <div
                                                    key={item.title}
                                                    className="rounded-3xl border border-white/10 bg-zinc-950/70 p-6"
                                                >
                                                    <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-fuchsia-500/20 bg-fuchsia-500/10">
                                                        <Icon className="h-5 w-5 text-fuchsia-300" />
                                                    </div>
                                                    <div className="space-y-5">
                                                        <div className="space-y-2">
                                                            <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                                                            <p className="text-sm leading-7 text-zinc-400">{item.description}</p>
                                                        </div>
                                                        <ul className="space-y-3">
                                                            {item.bullets.map((bullet) => (
                                                                <li key={bullet} className="flex gap-3 text-sm text-zinc-300">
                                                                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-fuchsia-300" />
                                                                    <span className="leading-7">{bullet}</span>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                        <div className="grid gap-3 rounded-2xl border border-white/10 bg-black/20 p-4">
                                                            <div className="space-y-1">
                                                                <div className="text-xs uppercase tracking-[0.24em] text-zinc-500">
                                                                    {t.help.labels.outcome}
                                                                </div>
                                                                <div className="text-sm text-zinc-300">{item.outcome}</div>
                                                            </div>
                                                            <div className="space-y-1">
                                                                <div className="text-xs uppercase tracking-[0.24em] text-zinc-500">
                                                                    {t.help.labels.entry}
                                                                </div>
                                                                <div className="text-sm text-zinc-300">{item.entry}</div>
                                                            </div>
                                                        </div>
                                                        <ActionLink
                                                            href={item.href}
                                                            label={item.cta}
                                                            className="inline-flex items-center gap-2 text-sm font-medium text-fuchsia-300 transition-colors hover:text-fuchsia-200"
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </HelpSection>

                                <HelpSection id="playbooks" title={featuresPage.playbooks.title}>
                                    <div className="grid gap-4 md:grid-cols-2">
                                        {featuresPage.playbooks.items.map((item) => (
                                            <div
                                                key={item.title}
                                                className="rounded-3xl border border-white/10 bg-white/[0.03] p-5"
                                            >
                                                <h3 className="mb-2 text-base font-semibold text-white">{item.title}</h3>
                                                <p className="text-sm leading-7 text-zinc-400">{item.description}</p>
                                            </div>
                                        ))}
                                    </div>
                                </HelpSection>
                            </>
                        ) : null}

                        {pageKey === "faq" ? (
                            <>
                                {faqPage.categories.map((category, index) => (
                                    <HelpSection key={category.title} id={`faq-${index}`} title={category.title}>
                                        <div className="space-y-3">
                                            {category.items.map((item) => (
                                                <details
                                                    key={item.q}
                                                    className="group rounded-3xl border border-white/10 bg-white/[0.03] p-5 open:border-white/20 open:bg-white/[0.05]"
                                                >
                                                    <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-left text-base font-medium text-white">
                                                        <span>{item.q}</span>
                                                        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-zinc-500 transition-transform group-open:rotate-90 group-open:text-zinc-300" />
                                                    </summary>
                                                    <p className="pt-4 text-sm leading-7 text-zinc-400">{item.a}</p>
                                                </details>
                                            ))}
                                        </div>
                                    </HelpSection>
                                ))}
                            </>
                        ) : null}

                        <section className="rounded-[2rem] border border-white/10 bg-white/[0.04] p-8">
                            <div className="space-y-3">
                                <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.24em] text-zinc-500">
                                    <LifeBuoy className="h-4 w-4" />
                                    {t.help.actions.support}
                                </div>
                                <h2 className="text-2xl font-semibold text-white">{t.help.support.title}</h2>
                                <p className="max-w-2xl text-sm leading-7 text-zinc-400">
                                    {t.help.support.description}
                                </p>
                                <ActionLink
                                    href={MAILTO_SUPPORT}
                                    label={t.help.actions.support}
                                    className="inline-flex items-center gap-2 text-sm font-medium text-blue-300 transition-colors hover:text-blue-200"
                                />
                            </div>
                        </section>
                    </main>

                    <aside className="relative">
                        <div className="space-y-6 lg:sticky lg:top-24">
                            <div className="rounded-3xl bg-white/[0.03] p-5">
                                <div className="mb-4 text-xs uppercase tracking-[0.24em] text-zinc-500">
                                    {t.help.quickActions}
                                </div>
                                <div className="space-y-3">
                                    {quickActions.map((action) => (
                                        <ActionLink
                                            key={action.label}
                                            href={action.href}
                                            label={action.label}
                                            className="group flex items-center justify-between rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-zinc-300 transition-colors hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                                        />
                                    ))}
                                </div>
                            </div>

                            <div className="rounded-3xl bg-white/[0.03] p-5">
                                <div className="mb-4 text-xs uppercase tracking-[0.24em] text-zinc-500">
                                    {t.help.pageDirectory}
                                </div>
                                <div className="space-y-3">
                                    {pageLinks.map((link) => (
                                        <Link
                                            key={link.key}
                                            href={link.href}
                                            className={cn(
                                                "block rounded-2xl border px-4 py-3 text-sm transition-colors",
                                                link.key === pageKey
                                                    ? "border-blue-500/30 bg-blue-500/10 text-white"
                                                    : "border-white/10 bg-black/20 text-zinc-300 hover:border-white/20 hover:text-white"
                                            )}
                                        >
                                            <div className="font-medium">{link.title}</div>
                                            <div className="mt-1 text-xs leading-6 text-zinc-500">{link.description}</div>
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </aside>
                </div>
            </div>
        </div>
    );
}
