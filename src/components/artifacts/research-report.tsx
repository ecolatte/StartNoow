"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { Copy, FileText, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

interface ResearchReportViewerProps {
    content: string
    title?: string
    className?: string
}

export function ResearchReportViewer({ content, title, className }: ResearchReportViewerProps) {
    const [copied, setCopied] = React.useState(false)
    const searchParams = useSearchParams()
    // 从 URL 获取当前文档 ID（如果有）
    const activeDocId = searchParams.get('view') === 'doc' ? searchParams.get('id') : null

    // Helper to insert content (using the executor mechanism indirectly or just copy)
    const handleCopy = () => {
        navigator.clipboard.writeText(content)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }

    const handleInsert = () => {
        // We can emit the manipulateDocument event or use the tool executor
        // Since we are in a component, dispatching a custom event is cleaner for now
        // or just use clipboard as a fallback if simpler

        // Dispatch event to insert into active document
        // This relies on the DocumentWorkspace listening to this or similar mechanism
        // But the robust way is to use the `manipulateDocument` tool logic.
        // For now, let's just dispatch a notification or try to insert if we have context.

        window.dispatchEvent(new CustomEvent('ai-tool-call', {
            detail: {
                name: 'manipulateDocument',
                args: {
                    action: 'insert',
                    content: `\n\n${content}\n\n`,
                    docId: activeDocId
                }
            }
        }))
    }

    return (
        <div className={cn("flex flex-col h-full bg-white dark:bg-zinc-950", className)}>
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
                <div className="flex items-center gap-2">
                    <FileText className="h-5 w-5 text-blue-500" />
                    <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                        {title || "Research Report"}
                    </h2>
                </div>
                <div className="flex items-center gap-2">
                    {activeDocId && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={handleInsert}
                            className="text-zinc-600 dark:text-zinc-400"
                        >
                            <FileText className="h-4 w-4 mr-2" />
                            Insert to Doc
                        </Button>
                    )}
                    <Button
                        variant="default"
                        size="sm"
                        onClick={handleCopy}
                        className={cn(copied && "bg-green-600 hover:bg-green-600")}
                    >
                        {copied ? (
                            <>
                                <Check className="h-4 w-4 mr-2" />
                                Copied
                            </>
                        ) : (
                            <>
                                <Copy className="h-4 w-4 mr-2" />
                                Copy
                            </>
                        )}
                    </Button>
                </div>
            </div>

            {/* Content - using Tailwind Typography */}
            <ScrollArea className="flex-1 px-8 py-6">
                <article className="prose prose-zinc dark:prose-invert max-w-4xl mx-auto pb-12 
                    prose-headings:font-semibold prose-h1:text-2xl prose-h2:text-xl prose-h3:text-lg
                    prose-p:leading-relaxed prose-li:my-0
                    prose-table:border prose-table:border-zinc-200 dark:prose-table:border-zinc-800
                    prose-th:bg-zinc-50 dark:prose-th:bg-zinc-900 prose-th:p-3
                    prose-td:p-3 prose-tr:border-b prose-tr:border-zinc-100 dark:prose-tr:border-zinc-800"
                >
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {content}
                    </ReactMarkdown>
                </article>
            </ScrollArea>
        </div>
    )
}
