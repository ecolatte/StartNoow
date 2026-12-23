export const helpContent = {
    en: {
        pageDirectory: "Browse Guides",
        contents: "On This Page",
        quickActions: "Quick Actions",
        labels: {
            bestFor: "Best for",
            entry: "Entry",
            outcome: "You get",
        },
        actions: {
            openProduct: "Open StartNoow",
            changelog: "View Changelog",
            support: "Contact Support",
        },
        support: {
            title: "Still need help?",
            description: "If these guides do not cover your use case, contact support or check the latest updates.",
        },
        navigation: {
            gettingStarted: {
                title: "Getting Started",
                description: "Understand the first three actions that matter.",
            },
            features: {
                title: "Features",
                description: "See what each module is for and where to enter.",
            },
            faq: {
                title: "FAQ",
                description: "Fast answers to the most common product questions.",
            },
        },
        pages: {
            gettingStarted: {
                tag: "Field Guide",
                title: "Start using StartNoow without reading a manual first.",
                subtitle: "This guide focuses on the shortest path from first login to first real result.",
                checklist: {
                    title: "Start Here",
                    description: "These are the three actions that unlock most of the product value.",
                    items: [
                        {
                            icon: "building",
                            title: "Create one team",
                            description: "Give your team a name so projects, docs, and AI stay in the same context.",
                            cta: "Sign in and start",
                            href: "/login",
                        },
                        {
                            icon: "rocket",
                            title: "Create your first working surface",
                            description: "Start with either a project or a document. You do not need to finish all settings before doing real work.",
                            cta: "Open the workbench",
                            href: "/dashboard",
                        },
                        {
                            icon: "sparkles",
                            title: "Give AI a concrete task",
                            description: "Use prompts such as 'create a launch plan', 'review this contract', or 'summarize this document' to get immediate value.",
                            cta: "Open AI",
                            href: "/dashboard",
                        },
                    ],
                },
                journeys: {
                    title: "Pick the path that matches your work",
                    description: "Start from the outcome you want, not from the module list.",
                    items: [
                        {
                            icon: "project",
                            title: "Plan a new project",
                            description: "Create a project, define milestones, and let AI help you break work down into actionable tasks.",
                            bestFor: "Kickoffs, launch plans, WBS, milestone planning",
                            entry: "Dashboard > Projects > New Project + AI",
                            cta: "Go to projects",
                            href: "/dashboard",
                        },
                        {
                            icon: "document",
                            title: "Draft or review a document",
                            description: "Use the AI editor to write proposals, revise documents, and review contracts in one place.",
                            bestFor: "Contracts, proposals, notes, policy docs",
                            entry: "Dashboard > Documents / AI Editor",
                            cta: "Open documents",
                            href: "/dashboard",
                        },
                        {
                            icon: "calendar",
                            title: "Run weekly execution",
                            description: "Use weekly planning to turn goals into a manageable cadence and keep execution visible.",
                            bestFor: "Weekly goals, reviews, execution rhythm",
                            entry: "Dashboard > Weekly Plan",
                            cta: "Open weekly planning",
                            href: "/dashboard",
                        },
                    ],
                },
                principles: {
                    title: "Use it the way power users do",
                    items: [
                        "Do not try to configure everything before starting. Begin with one concrete project or document.",
                        "Use AI for first drafts, decomposition, review, and analysis. Keep human judgment for priorities and final decisions.",
                        "Treat projects and docs as connected surfaces inside one team, not isolated tools.",
                        "Check changelog and help pages when you want to discover new workflows instead of guessing what is available.",
                    ],
                },
            },
            features: {
                tag: "Capability Map",
                title: "What each core module does best.",
                subtitle: "Use this page to understand where each capability fits and what kind of outcome to expect.",
                modules: {
                    title: "Core Capabilities",
                    description: "Every card below answers three questions: what it does, when to use it, and where to enter.",
                    items: [
                        {
                            icon: "sparkles",
                            title: "AI Assistant",
                            description: "A working AI surface for planning, analysis, document help, and operational support.",
                            bullets: [
                                "Turn a rough goal into a draft plan or task list.",
                                "Help review contracts, summarize documents, and propose next steps.",
                                "Keep context from the current team so output is more actionable.",
                            ],
                            outcome: "Faster first drafts, clearer next actions, less mechanical work.",
                            entry: "AI panel, project view, document editor",
                            cta: "Open the team",
                            href: "/dashboard",
                        },
                        {
                            icon: "project",
                            title: "Project Management",
                            description: "A project surface for structure, milestones, task breakdown, and progress visibility.",
                            bullets: [
                                "Create projects and phase work into milestones and tasks.",
                                "Track execution through different views instead of one long task list.",
                                "Use AI to accelerate decomposition and planning decisions.",
                            ],
                            outcome: "A clearer execution path from idea to delivery.",
                            entry: "Dashboard > Projects",
                            cta: "Open projects",
                            href: "/dashboard",
                        },
                        {
                            icon: "document",
                            title: "Documents",
                            description: "A block-based document surface designed for drafting, editing, and AI-assisted review.",
                            bullets: [
                                "Write long-form content without leaving the product context.",
                                "Review legal or business documents with AI assistance.",
                                "Use mentions and slash-style interactions for faster editing.",
                            ],
                            outcome: "Documents that move from draft to decision faster.",
                            entry: "Dashboard > Documents",
                            cta: "Open documents",
                            href: "/dashboard",
                        },
                        {
                            icon: "calendar",
                            title: "Weekly Plan",
                            description: "A weekly execution layer for goal setting, workload rhythm, and review.",
                            bullets: [
                                "Turn larger goals into a weekly operating cadence.",
                                "Make priorities visible before they become chaos.",
                                "Create a natural review loop instead of only reacting day by day.",
                            ],
                            outcome: "More consistent execution and better focus control.",
                            entry: "Dashboard > Weekly Plan",
                            cta: "Open weekly planning",
                            href: "/dashboard",
                        },
                        {
                            icon: "users",
                            title: "Team Collaboration",
                            description: "A shared team model so people, data, and AI context stay aligned.",
                            bullets: [
                                "Keep projects and docs inside the same team context.",
                                "Invite members and align around one operating surface.",
                                "Reduce context-switching between disconnected tools.",
                            ],
                            outcome: "A more coherent system for team execution.",
                            entry: "Team settings, member management, shared team space",
                            cta: "Open team settings",
                            href: "/dashboard",
                        },
                    ],
                },
                playbooks: {
                    title: "Recommended combinations",
                    items: [
                        {
                            title: "AI + Projects",
                            description: "Use AI to turn a goal into a structured project, then keep delivery visible through milestones and tasks.",
                        },
                        {
                            title: "AI + Documents",
                            description: "Draft a proposal or review a contract inside the document workflow instead of switching between tools.",
                        },
                        {
                            title: "Weekly Plan + Projects",
                            description: "Use projects for structure and weekly planning for execution rhythm.",
                        },
                    ],
                },
            },
            faq: {
                tag: "Quick Answers",
                title: "Frequently asked questions from first-time users.",
                subtitle: "This page is optimized for fast scanning. Open the item closest to your question.",
                categories: [
                    {
                        title: "Getting Started",
                        items: [
                            {
                                q: "Should I finish all settings before I start using StartNoow?",
                                a: "No. The fastest way to understand the product is to create one team and start one real task, project, or document.",
                            },
                            {
                                q: "What should a new user create first?",
                                a: "Start with the surface closest to your immediate need: a project for planning, a document for drafting or review.",
                            },
                        ],
                    },
                    {
                        title: "AI Usage",
                        items: [
                            {
                                q: "What is the best way to use StartNoow AI?",
                                a: "Give it concrete business tasks instead of generic prompts. Ask for plans, review, summaries, next steps, or decomposition tied to your current team context.",
                            },
                            {
                                q: "Should I rely on AI for final decisions?",
                                a: "Use AI to accelerate analysis and drafting, but keep final business, legal, and priority decisions with a human owner.",
                            },
                            {
                                q: "When should I use the AI panel instead of doing it manually?",
                                a: "Use AI when the task is repetitive, ambiguous, or heavy on synthesis. Do it manually when you already know the exact structure and only need quick edits.",
                            },
                        ],
                    },
                    {
                        title: "Projects and Docs",
                        items: [
                            {
                                q: "How are projects and documents meant to work together?",
                                a: "Projects give structure to execution, while documents hold richer context such as contracts, briefs, and decision records. They work best when used together, not separately.",
                            },
                        ],
                    },
                    {
                        title: "Team Setup",
                        items: [
                            {
                                q: "Why does StartNoow use a team model?",
                                a: "The team keeps people, documents, projects, and AI context aligned. It is the operating boundary for real work.",
                            },
                            {
                                q: "Can I start alone and invite others later?",
                                a: "Yes. A single-user workflow is a valid starting point. Invite collaborators once the team structure is already useful.",
                            },
                        ],
                    },
                    {
                        title: "Support and Product Updates",
                        items: [
                            {
                                q: "Where can I check what changed in the latest version?",
                                a: "Open the changelog page from settings or from the help center quick actions.",
                            },
                            {
                                q: "How do I contact support?",
                                a: "Use the support email shown in settings help or the contact action on these help pages.",
                            },
                            {
                                q: "Where should I send product feedback?",
                                a: "Send feedback by email for now so the team can triage it directly while the in-product feedback center is still being built.",
                            },
                        ],
                    },
                ],
            },
        },
    },
    cn: {
        pageDirectory: "浏览指南",
        contents: "本页内容",
        quickActions: "快捷入口",
        labels: {
            bestFor: "适合场景",
            entry: "进入路径",
            outcome: "你会获得",
        },
        actions: {
            openProduct: "打开 StartNoow",
            changelog: "查看更新日志",
            support: "联系客服",
        },
        support: {
            title: "还没找到想要的答案？",
            description: "如果这些指南还不够，可以直接联系支持团队，或者先看看最近的版本更新。",
        },
        navigation: {
            gettingStarted: {
                title: "新手指南",
                description: "先做哪三步，才能最快感受到产品价值。",
            },
            features: {
                title: "功能介绍",
                description: "看清每个模块适合解决什么问题、从哪里进入。",
            },
            faq: {
                title: "常见问题",
                description: "集中回答第一次使用时最容易卡住的问题。",
            },
        },
        pages: {
            gettingStarted: {
                tag: "上手手册",
                title: "不用先读完整说明书，也能开始用 StartNoow。",
                subtitle: "这份指南只讲最短路径：从第一次登录，到第一次做出真实结果。",
                checklist: {
                    title: "先做这三步",
                    description: "这三步能最快打开 StartNoow 的核心价值。",
                    items: [
                        {
                            icon: "building",
                            title: "创建一个团队",
                            description: "先给你的团队一个统一上下文，让项目、文档和 AI 都在同一个空间里协作。",
                            cta: "登录并开始",
                            href: "/login",
                        },
                        {
                            icon: "rocket",
                            title: "先创建第一个工作界面",
                            description: "从一个项目或一篇文档开始就够了，不需要先把所有设置项全部补齐再开始干活。",
                            cta: "打开团队",
                            href: "/dashboard",
                        },
                        {
                            icon: "sparkles",
                            title: "给 AI 一个具体任务",
                            description: "比如“生成一个项目启动计划”“审查这份合同”“总结这篇文档”，让 AI 立刻进入可见产出。",
                            cta: "进入 AI 团队",
                            href: "/dashboard",
                        },
                    ],
                },
                journeys: {
                    title: "按你的工作目标选择起点",
                    description: "不要从模块列表开始看，先从你眼下最想解决的问题出发。",
                    items: [
                        {
                            icon: "project",
                            title: "我要规划一个新项目",
                            description: "创建项目、拆阶段、定阶段，再让 AI 帮你把目标拆成可执行任务。",
                            bestFor: "项目启动、方案落地、WBS、阶段规划",
                            entry: "团队 > 项目 > 新建项目 + AI",
                            cta: "进入项目",
                            href: "/dashboard",
                        },
                        {
                            icon: "document",
                            title: "我要写文档或审文档",
                            description: "用 AI 编辑器写方案、改文案、审合同，把产出和分析都留在同一个工作流里。",
                            bestFor: "合同、方案、会议纪要、制度文档",
                            entry: "团队 > 文档 / AI 编辑器",
                            cta: "进入文档",
                            href: "/dashboard",
                        },
                        {
                            icon: "calendar",
                            title: "我要建立每周执行节奏",
                            description: "把目标落到周计划里，用固定节奏跟踪推进，而不是每天被动响应。",
                            bestFor: "周目标、复盘、执行节奏管理",
                            entry: "团队 > 周计划",
                            cta: "进入周计划",
                            href: "/dashboard",
                        },
                    ],
                },
                principles: {
                    title: "高频用户通常这样用",
                    items: [
                        "不要试图先把所有设置做完再开始，用一个真实项目或真实文档先跑起来。",
                        "把 AI 用在初稿、拆解、审查和分析上，把优先级判断和最终决策留给人。",
                        "把项目和文档当成同一个团队里的不同工作面，而不是分离的工具。",
                        "想了解新能力时，优先看更新日志和帮助中心，而不是靠猜。",
                    ],
                },
            },
            features: {
                tag: "能力地图",
                title: "每个核心模块，最擅长帮你解决什么问题。",
                subtitle: "这一页的目标不是列功能清单，而是让你快速知道：什么时候该用它、能得到什么结果、从哪里进入。",
                modules: {
                    title: "核心能力",
                    description: "每张卡都回答三个问题：它能做什么、适合什么场景、从哪里进入。",
                    items: [
                        {
                            icon: "sparkles",
                            title: "AI 助手",
                            description: "一个真正可工作的 AI 操作界面，用来做规划、分析、文档协作和运营支持。",
                            bullets: [
                                "把模糊目标转成计划、结构或任务列表。",
                                "帮助审合同、总结文档、提出下一步建议。",
                                "结合当前团队上下文输出更接近真实工作的结果。",
                            ],
                            outcome: "更快拿到初稿、思路和下一步动作，减少机械性工作。",
                            entry: "AI 面板、项目视图、文档编辑器",
                            cta: "进入团队",
                            href: "/dashboard",
                        },
                        {
                            icon: "project",
                            title: "项目管理",
                            description: "为项目结构、阶段、任务拆解和执行可见性而设计的工作面。",
                            bullets: [
                                "创建项目并拆分成阶段和任务。",
                                "通过不同视图管理推进，而不是只看一条长长的任务清单。",
                                "用 AI 加速规划和拆解决策。",
                            ],
                            outcome: "从想法到交付，执行路径更清晰。",
                            entry: "团队 > 项目",
                            cta: "进入项目",
                            href: "/dashboard",
                        },
                        {
                            icon: "document",
                            title: "文档系统",
                            description: "一个块级文档空间，适合写作、编辑、审查和 AI 辅助协作。",
                            bullets: [
                                "在同一个产品上下文里完成长文档写作。",
                                "对合同或业务文档做 AI 辅助审查。",
                                "用提及和命令式交互提高编辑效率。",
                            ],
                            outcome: "文档从初稿到可决策版本更快。",
                            entry: "团队 > 文档",
                            cta: "进入文档",
                            href: "/dashboard",
                        },
                        {
                            icon: "calendar",
                            title: "周计划",
                            description: "围绕目标设定、节奏管理和复盘形成的每周执行层。",
                            bullets: [
                                "把较大的目标落到周节奏里。",
                                "在事情变成混乱之前先看见优先级。",
                                "形成自然的周复盘机制，而不是每天被动救火。",
                            ],
                            outcome: "执行更稳定，注意力更可控。",
                            entry: "团队 > 周计划",
                            cta: "进入周计划",
                            href: "/dashboard",
                        },
                        {
                            icon: "users",
                            title: "团队协作",
                            description: "让成员、数据和 AI 上下文维持一致的一套共享团队模型。",
                            bullets: [
                                "把项目和文档放在同一个团队上下文里。",
                                "邀请成员后围绕同一个操作界面协作。",
                                "减少在多个割裂工具之间来回切换。",
                            ],
                            outcome: "团队协作更完整，执行上下文更统一。",
                            entry: "团队设置、成员管理、共享团队",
                            cta: "进入设置",
                            href: "/dashboard",
                        },
                    ],
                },
                playbooks: {
                    title: "推荐组合方式",
                    items: [
                        {
                            title: "AI + 项目",
                            description: "先用 AI 把目标变成结构化项目，再用阶段和任务把执行持续推进下去。",
                        },
                        {
                            title: "AI + 文档",
                            description: "在文档工作流里直接写方案、改文案、审合同，而不是在多个工具间切换。",
                        },
                        {
                            title: "周计划 + 项目",
                            description: "项目负责结构，周计划负责节奏，两者配合比单独使用更有效。",
                        },
                    ],
                },
            },
            faq: {
                tag: "快速答疑",
                title: "第一次使用 StartNoow 时最常见的问题。",
                subtitle: "这一页适合快速扫读，直接展开最接近你问题的那一项即可。",
                categories: [
                    {
                        title: "开始使用",
                        items: [
                            {
                                q: "是不是要先把所有设置都填好，才能开始用？",
                                a: "不是。最快的方式是先创建一个团队，然后从一个真实的项目或文档开始。",
                            },
                            {
                                q: "新用户第一步更推荐先建项目，还是先写文档？",
                                a: "看你眼下最紧的需求。要规划和推进，就先建项目；要写方案、记内容或审合同，就先从文档开始。",
                            },
                        ],
                    },
                    {
                        title: "AI 使用",
                        items: [
                            {
                                q: "StartNoow AI 最适合拿来做什么？",
                                a: "最适合处理规划、拆解、总结、审查、分析这类需要理解上下文但又耗时间的工作。",
                            },
                            {
                                q: "AI 的结果能不能继续改？",
                                a: "可以。AI 更像你的起草和分析助手，结果应该继续被编辑、调整和确认。",
                            },
                            {
                                q: "什么时候适合用 AI，什么时候适合手动做？",
                                a: "当任务重复、模糊、需要综合判断时更适合用 AI；当你已经知道明确结构，只需要快速改几处时，手动通常更直接。",
                            },
                        ],
                    },
                    {
                        title: "项目与文档",
                        items: [
                            {
                                q: "项目和文档应该怎么配合？",
                                a: "项目负责执行结构，文档负责保存更丰富的上下文，比如合同、方案和决策记录。两者配合使用效果最好。",
                            },
                        ],
                    },
                    {
                        title: "团队设置",
                        items: [
                            {
                                q: "为什么一定要有团队？",
                                a: "团队是项目、文档、成员和 AI 上下文汇总的边界。没有这个边界，信息很容易散掉。",
                            },
                            {
                                q: "我可以先自己用，之后再邀请团队成员吗？",
                                a: "可以。一个人先把团队跑顺，再逐步邀请成员，是很自然的起步方式。",
                            },
                        ],
                    },
                    {
                        title: "支持与产品更新",
                        items: [
                            {
                                q: "最新版本改了什么，去哪里看？",
                                a: "可以从设置里的更新日志入口进入，也可以直接从帮助中心的快捷入口查看。",
                            },
                            {
                                q: "怎么联系 StartNoow 支持团队？",
                                a: "通过设置帮助里的邮箱入口或本页底部的联系支持按钮即可。",
                            },
                            {
                                q: "产品反馈现在应该发到哪里？",
                                a: "当前建议直接通过邮件反馈，团队能更快分流和处理，产品内反馈中心后续再补齐。",
                            },
                        ],
                    },
                ],
            },
        },
    },
} as const
