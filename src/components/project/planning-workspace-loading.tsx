'use client'

import * as React from 'react'
import { FolderKanban } from 'lucide-react'

export function PlanningWorkspaceLoading({ compact = false }: { compact?: boolean }) {
    return (
        <div className="flex h-full min-h-0 flex-col bg-background">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border/70 px-4">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-muted/40">
                        <FolderKanban className="h-4 w-4 text-foreground" />
                    </div>
                    <div>
                        <div className="h-3.5 w-32 rounded bg-muted" />
                        <div className="mt-1.5 h-2.5 w-20 rounded bg-muted/70" />
                    </div>
                </div>
                <div className="h-8 w-24 rounded-md bg-muted" />
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px] overflow-hidden">
                <main className="min-w-0 overflow-hidden">
                    <div className="mx-auto max-w-5xl px-8 py-8">
                        <div className="border-b border-border pb-6">
                            <div className="h-3 w-36 rounded bg-muted/70" />
                            <div className="mt-4 h-8 w-72 rounded bg-muted" />
                            <div className="mt-4 space-y-2">
                                <div className="h-3 w-full max-w-2xl rounded bg-muted/70" />
                                <div className="h-3 w-full max-w-xl rounded bg-muted/70" />
                            </div>
                        </div>

                        <div className="mt-8 space-y-5">
                            {Array.from({ length: compact ? 2 : 3 }).map((_, index) => (
                                <div key={index} className="border-b border-border/70 pb-5 last:border-b-0">
                                    <div className="flex gap-4">
                                        <div className="h-7 w-7 shrink-0 rounded-md bg-muted" />
                                        <div className="min-w-0 flex-1">
                                            <div className="h-4 w-48 rounded bg-muted" />
                                            <div className="mt-3 h-3 w-full max-w-xl rounded bg-muted/70" />
                                            <div className="mt-4 space-y-2">
                                                <div className="h-14 rounded-md border border-border/70 bg-card" />
                                                <div className="h-14 rounded-md border border-border/70 bg-card" />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </main>

                <aside className="min-h-0 border-l border-border/70 bg-muted/20 p-5">
                    <div className="h-3 w-20 rounded bg-muted/70" />
                    <div className="mt-3 h-4 w-24 rounded bg-muted" />
                    <div className="mt-6 h-1.5 w-full rounded bg-muted" />
                    <div className="mt-5 grid grid-cols-2 gap-2">
                        <div className="h-8 rounded bg-background" />
                        <div className="h-8 rounded bg-background" />
                        <div className="h-8 rounded bg-background" />
                        <div className="h-8 rounded bg-background" />
                    </div>
                </aside>
            </div>
        </div>
    )
}
