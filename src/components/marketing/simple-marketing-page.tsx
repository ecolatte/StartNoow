"use client"

import Link from "next/link"
import { ArrowRight, Mail } from "lucide-react"
import { useLanguage } from "@/components/marketing/language-provider"
import { Button } from "@/components/ui/button"

type SimpleMarketingPageKey = "about" | "blog" | "careers" | "contact" | "security"

const pageContent = {
    en: {
        about: {
            label: "About",
            title: "StartNoow helps lean teams turn intent into shipped work.",
            description:
                "We build an intelligent operating system for solo founders, innovation teams, and companies that want AI to manage the process while people stay focused on decisions and outcomes.",
            sections: [
                ["Product belief", "The system should carry operational complexity and show users results, risks, suggestions, and key confirmations."],
                ["Who it is for", "Modern teams that need projects, tasks, documents, and AI collaborators in one coherent workspace."],
            ],
        },
        blog: {
            label: "Blog",
            title: "Field notes from building an AI operating system.",
            description:
                "Long-form product notes and engineering essays are being prepared. For now, follow the changelog for released product updates.",
            sections: [
                ["Coming next", "Practical posts about AI project management, intelligent workflows, and StartNoow product decisions."],
                ["Current updates", "The changelog remains the source for shipped improvements and release highlights."],
            ],
        },
        careers: {
            label: "Careers",
            title: "Build tools for people who want fewer tools.",
            description:
                "We are not running a broad hiring process right now, but we are always interested in people who care about product clarity, AI systems, and pragmatic execution.",
            sections: [
                ["What we value", "Simple user-facing experiences backed by rigorous systems, clear judgment, and high ownership."],
                ["How to reach us", "Send a concise note about the kind of work you want to do and the strongest evidence of your craft."],
            ],
        },
        contact: {
            label: "Contact",
            title: "Talk to the StartNoow team.",
            description:
                "For product questions, sales conversations, support, or partnership discussions, send us the context and we will route it to the right person.",
            sections: [
                ["Support", "For account or product help, include your workspace, affected page, and the outcome you expected."],
                ["Sales", "For team plans or deployment questions, include team size, use case, and timeline."],
            ],
        },
        security: {
            label: "Security",
            title: "Security is part of the product surface, not an afterthought.",
            description:
                "StartNoow is designed around tenant isolation, permission checks, controlled data access, and auditability for AI-assisted work.",
            sections: [
                ["Access control", "Workspace and project data are protected by scoped permissions and server-side checks."],
                ["Operational discipline", "Sensitive operations are treated as product flows with clear confirmations, logs, and recovery paths."],
            ],
        },
        actions: {
            primary: "Open changelog",
            secondary: "Email us",
        },
    },
    cn: {
        about: {
            label: "关于我们",
            title: "StartNoow 帮助小团队把想法推进成结果。",
            description:
                "我们正在构建一个 AI 时代的智能化操作系统，让系统承担流程与管理复杂度，让人专注在判断、确认和真正重要的产出上。",
            sections: [
                ["产品信念", "系统应该承接运营复杂度，把结果、风险、建议和关键确认呈现给用户。"],
                ["适用团队", "需要把项目、任务、文档和 AI 协作者放进同一个工作空间的现代团队。"],
            ],
        },
        blog: {
            label: "博客",
            title: "关于 AI 操作系统的产品与工程笔记。",
            description:
                "长文内容正在整理中。当前请先通过更新日志了解 StartNoow 已发布的产品改进。",
            sections: [
                ["后续内容", "我们会发布关于 AI 项目管理、智能工作流和产品取舍的实用文章。"],
                ["当前更新", "更新日志仍然是查看已发布能力和版本亮点的正式入口。"],
            ],
        },
        careers: {
            label: "招聘",
            title: "一起做一款让用户少用工具的工具。",
            description:
                "目前没有大规模招聘流程，但我们一直欢迎重视产品清晰度、AI 系统和务实执行的人联系。",
            sections: [
                ["我们重视", "简单直接的用户体验、严谨的系统设计、清晰判断和高质量交付。"],
                ["如何联系", "请简要说明你想做的工作，以及最能证明能力的作品或经历。"],
            ],
        },
        contact: {
            label: "联系我们",
            title: "联系 StartNoow 团队。",
            description:
                "产品咨询、销售沟通、支持请求或合作讨论，都可以把背景发给我们，我们会转给合适的人处理。",
            sections: [
                ["产品支持", "请说明你的团队、遇到问题的页面，以及你原本期望看到的结果。"],
                ["销售咨询", "请说明团队规模、使用场景和预期时间。"],
            ],
        },
        security: {
            label: "安全",
            title: "安全是产品体验的一部分，不是事后补丁。",
            description:
                "StartNoow 围绕租户隔离、权限检查、受控数据访问和 AI 协作审计来设计系统。",
            sections: [
                ["访问控制", "团队与项目数据通过范围化权限和服务端校验保护。"],
                ["运行纪律", "敏感操作会以清晰确认、记录和恢复路径承载，而不是混入普通流程。"],
            ],
        },
        actions: {
            primary: "查看更新日志",
            secondary: "发送邮件",
        },
    },
} as const

export function SimpleMarketingPage({ page }: { page: SimpleMarketingPageKey }) {
    const { language } = useLanguage()
    const content = pageContent[language]
    const current = content[page]

    return (
        <div className="min-h-screen bg-black pt-28 text-white">
            <section className="mx-auto grid max-w-6xl gap-12 px-4 pb-24 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
                <div className="space-y-7">
                    <div className="inline-flex rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-zinc-300">
                        {current.label}
                    </div>
                    <div className="space-y-5">
                        <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
                            {current.title}
                        </h1>
                        <p className="max-w-2xl text-base leading-7 text-zinc-400 sm:text-lg">
                            {current.description}
                        </p>
                    </div>
                    <div className="flex flex-col gap-3 sm:flex-row">
                        <Button asChild className="h-11 rounded-full bg-white px-5 text-black hover:bg-zinc-200">
                            <Link href="/changelog">
                                {content.actions.primary}
                                <ArrowRight className="h-4 w-4" />
                            </Link>
                        </Button>
                        <Button asChild variant="outline" className="h-11 rounded-full border-white/15 bg-transparent px-5 text-white hover:bg-white/10 hover:text-white">
                            <a href="mailto:support@startnoow.com">
                                <Mail className="h-4 w-4" />
                                {content.actions.secondary}
                            </a>
                        </Button>
                    </div>
                </div>

                <div className="grid content-start gap-4">
                    {current.sections.map(([title, description]) => (
                        <section key={title} className="rounded-lg border border-white/10 bg-white/[0.04] p-6">
                            <h2 className="text-base font-semibold text-white">{title}</h2>
                            <p className="mt-3 text-sm leading-6 text-zinc-400">{description}</p>
                        </section>
                    ))}
                </div>
            </section>
        </div>
    )
}
