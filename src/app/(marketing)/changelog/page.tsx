"use client";

import { useMemo, useState } from "react";
import { Sparkles, Wrench, Zap, Calendar, ChevronDown } from "lucide-react";
import { useLanguage } from "@/components/marketing/language-provider";
import type { content } from "@/lib/i18n/content";

const SMART_MEMBER_HIGHLIGHT = "智能成员";
const SMART_MEMBER_WHITE_VERSION = "v1.4.0";
const INITIAL_VISIBLE_ITEMS = 5;
const CHANGE_TYPE_ORDER = ["New", "Improved", "Fixed"] as const;

const getBadgeColor = (type: string) => {
    switch (type) {
        case "New":
        case "Core":
        case "Init":
            return "bg-indigo-500/20 text-indigo-300 border-indigo-500/30";
        case "Improved":
            return "bg-blue-500/20 text-blue-300 border-blue-500/30";
        case "Fixed":
        case "Security":
        case "Infra":
        case "Auth":
            return "bg-orange-500/20 text-orange-300 border-orange-500/30";
        default:
            return "bg-zinc-800 text-zinc-400 border-zinc-700";
    }
};

const getDisplayType = (type: string) => (type === "New" ? "NEW" : type);

const getIcon = (type: string) => {
    switch (type) {
        case "New":
        case "Core":
        case "Init":
            return <Sparkles className="h-3 w-3 mr-1" />;
        case "Improved":
            return <Zap className="h-3 w-3 mr-1" />;
        case "Fixed":
        case "Security":
        case "Infra":
        case "Auth":
            return <Wrench className="h-3 w-3 mr-1" />;
        default:
            return null;
    }
};

const renderHighlightedText = (text: string, version?: string) => {
    const highlightIndex = text.indexOf(SMART_MEMBER_HIGHLIGHT);

    if (highlightIndex === -1) {
        return text;
    }

    const highlightClassName = version === SMART_MEMBER_WHITE_VERSION
        ? "text-white"
        : "bg-linear-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent";

    return (
        <>
            {text.slice(0, highlightIndex)}
            <span className={highlightClassName}>
                {SMART_MEMBER_HIGHLIGHT}
            </span>
            {text.slice(highlightIndex + SMART_MEMBER_HIGHLIGHT.length)}
        </>
    );
};

const renderChangelogTitle = (title: string, version?: string) => renderHighlightedText(title, version);

export default function ChangelogPage() {
    const { t } = useLanguage();
    const [showAllItems, setShowAllItems] = useState(false);
    const changelogItems = t.changelog.items;
    const visibleItems = showAllItems ? changelogItems : changelogItems.slice(0, INITIAL_VISIBLE_ITEMS);
    const hiddenItemCount = Math.max(changelogItems.length - INITIAL_VISIBLE_ITEMS, 0);
    const hasHiddenItems = hiddenItemCount > 0;
    const loadMoreLabel = t.changelog.loadMore.replace("{count}", String(hiddenItemCount));

    return (
        <div className="min-h-screen bg-black pt-24 pb-20">
            <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">

                {/* Header */}
                <div className="text-center mb-16">
                    <h1 className="text-4xl font-bold text-white mb-4">{t.changelog.title}</h1>
                    <p className="text-xl text-zinc-400">{t.changelog.subtitle}</p>
                </div>

                {/* Coming Soon */}
                <div className="mb-12 border border-dashed border-white/20 rounded-xl p-6 bg-white/5 hover:bg-white/10 transition-colors group cursor-default">
                    <div className="flex items-center gap-4">
                        <div className="h-10 w-10 rounded-full bg-zinc-800 flex items-center justify-center">
                            <Calendar className="h-5 w-5 text-zinc-400" />
                        </div>
                        <div>
                            <h3 className="text-white font-medium">{t.changelog.comingSoon.title}</h3>
                            <p className="text-sm text-zinc-500">{t.changelog.comingSoon.description}</p>
                        </div>
                    </div>
                </div>

                {/* Timeline */}
                <div className="relative border-l border-white/10 ml-4 md:ml-0 pl-8 md:pl-12 space-y-8">
                    {visibleItems.map((entry) => (
                        <ChangelogEntry
                            key={entry.version ?? entry.date}
                            entry={entry}
                        />
                    ))}
                </div>

                {hasHiddenItems && !showAllItems ? (
                    <div className="mt-10 flex justify-center">
                        <button
                            type="button"
                            onClick={() => setShowAllItems(true)}
                            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                        >
                            <ChevronDown className="h-4 w-4" />
                            {loadMoreLabel}
                        </button>
                    </div>
                ) : null}
            </div>
        </div>
    );
}

type ChangelogItem = (typeof content)["en"]["changelog"]["items"][number];

function ChangelogEntry({ entry }: { entry: ChangelogItem }) {
    const groupedChanges = useMemo(() => groupChangesByType(entry.changes), [entry.changes]);

    return (
        <article className="relative">
            {/* Timeline Node */}
            <div className="absolute -left-[41px] md:-left-[57px] top-0 h-5 w-5 rounded-full bg-black border-2 border-zinc-700 flex items-center justify-center z-10">
                <div className="h-2 w-2 rounded-full bg-zinc-500" />
            </div>

            {/* Content Card */}
            <div className="bg-zinc-900/50 backdrop-blur-sm border border-white/10 rounded-xl p-6 hover:border-white/20 transition-colors">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-6">
                    <div className="flex items-center gap-3">
                        {entry.version && (
                            <span className="text-2xl font-bold text-white">{entry.version}</span>
                        )}
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-zinc-800 text-zinc-400 border border-zinc-700">
                            {getDisplayType(entry.type)}
                        </span>
                    </div>
                    <time className="text-sm text-zinc-500 font-mono">{entry.date}</time>
                </div>

                <h2 className="text-xl font-semibold text-white mb-5">{renderChangelogTitle(entry.title, entry.version)}</h2>

                <div className="space-y-5">
                    {groupedChanges.map(group => (
                        <section key={group.type} aria-label={getDisplayType(group.type)} className="space-y-3">
                            <div className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${getBadgeColor(group.type)}`}>
                                {getIcon(group.type)}
                                {getDisplayType(group.type)}
                            </div>
                            <ul className="space-y-2">
                                {group.items.map((change, index) => (
                                    <li key={`${change.text}-${index}`} className="flex gap-3 text-sm text-zinc-300">
                                        <span className="mt-2 h-1.5 w-1.5 rounded-full bg-zinc-600 shrink-0" />
                                        <span className="leading-relaxed">{renderHighlightedText(change.text, entry.version)}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            </div>
        </article>
    );
}

function groupChangesByType(changes: ChangelogItem["changes"]) {
    const order = new Map<string, number>(CHANGE_TYPE_ORDER.map((type, index) => [type, index]));
    const groups = new Map<string, ChangelogItem["changes"]>();

    for (const change of changes) {
        const currentGroup = groups.get(change.type);
        if (currentGroup) {
            currentGroup.push(change);
        } else {
            groups.set(change.type, [change]);
        }
    }

    return Array.from(groups, ([type, items]) => ({ type, items })).sort((a, b) => {
        const left = order.get(a.type) ?? CHANGE_TYPE_ORDER.length;
        const right = order.get(b.type) ?? CHANGE_TYPE_ORDER.length;

        if (left !== right) {
            return left - right;
        }

        return a.type.localeCompare(b.type);
    });
}
