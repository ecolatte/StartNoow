"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Sparkles, Building2, Rocket, ArrowRight, Wallet, FolderKanban, Calendar, Cpu } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { useOnboarding, OnboardingLayout } from "./onboarding-provider"
import { AiShortcutDemo } from "./ai-shortcut-demo"
import { useLanguage } from "@/components/marketing/language-provider"

// ============================================
// 步骤 1: 欢迎页面
// ============================================

// ============================================
// 步骤 1: 欢迎页面
// ============================================

export function WelcomeStep() {
    const { setCanGoNext } = useOnboarding()
    const { t } = useLanguage()

    React.useEffect(() => {
        // 欢迎页面始终可以进入下一步
        setCanGoNext(true)
    }, [setCanGoNext])

    return (
        <OnboardingLayout nextButtonText={t.onboarding.welcome.start}>
            <div className="text-center space-y-16 max-w-4xl mx-auto">


                {/* 标题 */}
                <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="space-y-4"
                >
                    <h1 className="text-[40px] font-bold text-white tracking-tight">
                        {t.onboarding.welcome.title}
                    </h1>
                    <p className="text-zinc-400 text-base max-w-lg mx-auto leading-relaxed">
                        {t.onboarding.welcome.description}
                    </p>
                </motion.div>

                {/* 特性列表 - 极简风格 */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4 }}
                    className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-4 pt-12"
                >
                    {[
                        { icon: FolderKanban, title: t.onboarding.welcome.features.collab.title, desc: t.onboarding.welcome.features.collab.desc },
                        { icon: Sparkles, title: t.onboarding.welcome.features.ai.title, desc: t.onboarding.welcome.features.ai.desc },
                        { icon: Calendar, title: t.onboarding.welcome.features.weekly.title, desc: t.onboarding.welcome.features.weekly.desc },
                        { icon: Cpu, title: t.onboarding.welcome.features.ris.title, desc: t.onboarding.welcome.features.ris.desc },
                    ].map((feature, index) => (
                        <div
                            key={index}
                            className="group p-4 rounded-2xl bg-white/5 hover:bg-white/10 transition-colors duration-300 flex flex-col items-center"
                        >
                            <div className="mb-6 pt-2 group-hover:scale-110 transition-transform duration-300">
                                <feature.icon className="h-9 w-9 text-white stroke-[1.5]" />
                            </div>
                            <div className="text-lg font-semibold text-white mb-2">{feature.title}</div>
                            <div className="text-sm text-zinc-500 group-hover:text-zinc-400 transition-colors pb-1">{feature.desc}</div>
                        </div>
                    ))}
                </motion.div>
            </div>
        </OnboardingLayout>
    )
}

// ============================================
// 步骤 2: 企业/工作室信息
// ============================================

export function CompanyInfoStep() {
    const { data, updateData, setCanGoNext } = useOnboarding()
    const { t } = useLanguage()

    React.useEffect(() => {
        // 当企业名称和简称都填写时，可以进入下一步
        const isValid = data.companyName.trim().length > 0 && data.companyShortName.trim().length > 0
        setCanGoNext(isValid)
    }, [data.companyName, data.companyShortName, setCanGoNext])

    // 根据名称自动生成简称建议
    const handleNameChange = (name: string) => {
        updateData({ companyName: name })
    }

    const handleNameBlur = () => {
        // 如果简称为空，自动从名称中提取
        if (!data.companyShortName && data.companyName.length > 0) {
            // 简单的简称生成逻辑：取前 4 个字符或第一个词
            const shortName = data.companyName.replace(/有限公司|公司|工作室|团队|设计|科技/g, "").slice(0, 6)
            if (shortName) {
                updateData({ companyShortName: shortName })
            }
        }
    }

    return (
        <OnboardingLayout>
            <div className="space-y-16 max-w-xl mx-auto text-center">
                {/* 标题 */}
                <div className="space-y-4">
                    <h2 className="text-[28px] font-bold text-white">
                        {t.onboarding.company.title}
                    </h2>
                    <p className="text-zinc-400 text-base">
                        {t.onboarding.company.description}
                    </p>
                </div>

                {/* 表单 - 居中布局 */}
                <div className="space-y-6 text-left">
                    {/* 企业全称 */}
                    <div className="space-y-2">
                        <Label htmlFor="companyName" className="text-zinc-300 ml-1">
                            {t.onboarding.company.nameLabel}
                        </Label>
                        <Input
                            id="companyName"
                            value={data.companyName}
                            onChange={(e) => handleNameChange(e.target.value)}
                            onBlur={handleNameBlur}
                            className="h-16 rounded-2xl bg-white/5 border-white/10 text-white placeholder:text-zinc-600 focus:border-blue-500 focus:ring-blue-500/20 text-lg px-6 transition-all"
                        />
                    </div>

                    {/* 简称 */}
                    <div className="space-y-2">
                        <Label htmlFor="companyShortName" className="text-zinc-300 ml-1">
                            {t.onboarding.company.shortNameLabel}
                        </Label>
                        <Input
                            id="companyShortName"
                            value={data.companyShortName}
                            onChange={(e) => updateData({ companyShortName: e.target.value })}
                            className="h-16 rounded-2xl bg-white/5 border-white/10 text-white placeholder:text-zinc-600 focus:border-blue-500 focus:ring-blue-500/20 text-lg px-6 transition-all"
                        />
                    </div>

                    {/* 预览 */}
                    <AnimatePresence>
                        {data.companyShortName && (
                            <motion.div
                                initial={{ opacity: 0, height: 0, marginTop: 0 }}
                                animate={{ opacity: 1, height: "auto", marginTop: 24 }}
                                exit={{ opacity: 0, height: 0, marginTop: 0 }}
                                className="overflow-hidden"
                            >
                                <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-center">
                                    <p className="text-blue-300">
                                        {t.onboarding.company.preview}
                                        <span className="font-bold ml-2 text-blue-200 text-lg">{data.companyShortName}</span>
                                    </p>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </OnboardingLayout>
    )
}

// ============================================
// 步骤 3: AI 快捷键演示
// ============================================

export function AiShortcutStep() {
    const { setCanGoNext } = useOnboarding()
    const { t } = useLanguage()
    const [hasShownDemo, setHasShownDemo] = React.useState(false)

    React.useEffect(() => {
        // 演示动画播放后才能进入下一步
        const timer = setTimeout(() => {
            setHasShownDemo(true)
            setCanGoNext(true)
        }, 2000) // 2秒后允许继续

        return () => clearTimeout(timer)
    }, [setCanGoNext])

    return (
        <OnboardingLayout>
            <div className="space-y-16 max-w-3xl mx-auto text-center">
                {/* 标题 */}
                <div className="space-y-4">
                    <h2 className="text-[28px] font-bold text-white">
                        {t.onboarding.aiShortcut.title}
                    </h2>
                    <p className="text-zinc-400 text-base">
                        {t.onboarding.aiShortcut.description.split("{cmd}").map((part: string, i: number, arr: string[]) => {
                            if (i === arr.length - 1) return part
                            return (
                                <React.Fragment key={i}>
                                    {part}
                                    <kbd className="px-2.5 py-1.5 rounded-lg bg-zinc-800 text-zinc-200 font-mono text-base border border-white/10 mx-1">⌘</kbd>
                                </React.Fragment>
                            )
                        }).map((part: string | React.ReactNode, i: number) => {
                            if (typeof part === 'string' && part.includes("{k}")) {
                                const subParts = part.split("{k}")
                                return (
                                    <React.Fragment key={i}>
                                        {subParts.map((subPart: string, j: number, subArr: string[]) => {
                                            if (j === subArr.length - 1) return subPart
                                            return (
                                                <React.Fragment key={j}>
                                                    {subPart}
                                                    <kbd className="px-2.5 py-1.5 rounded-lg bg-zinc-800 text-zinc-200 font-mono text-base border border-white/10 mx-1">K</kbd>
                                                </React.Fragment>
                                            )
                                        })}
                                    </React.Fragment>
                                )
                            }
                            return part
                        })}
                    </p>
                </div>

                {/* 动画演示容器 */}
                <div className="rounded-2xl overflow-hidden shadow-2xl border border-white/10">
                    <AiShortcutDemo />
                </div>

                {/* 提示 */}
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: hasShownDemo ? 1 : 0.5 }}
                    className="h-8"
                >
                    {hasShownDemo && (
                        <span className="inline-block text-zinc-500 animate-pulse">
                            {t.onboarding.aiShortcut.continue}
                        </span>
                    )}
                </motion.div>
            </div>
        </OnboardingLayout>
    )
}

// ============================================
// 步骤 4: 准备就绪
// ============================================

export function ReadyStep() {
    const { setCanGoNext, data } = useOnboarding()
    const { t } = useLanguage()

    React.useEffect(() => {
        setCanGoNext(true)
    }, [setCanGoNext])

    return (
        <OnboardingLayout
            nextButtonText={t.onboarding.ready.start}
            nextButtonIcon={<ArrowRight className="h-4 w-4 ml-2" />}
        >
            <div className="text-center space-y-16 max-w-3xl mx-auto">


                {/* 标题 */}
                <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="space-y-4"
                >
                    <h1 className="text-[28px] font-bold text-white">
                        {t.onboarding.ready.title}
                    </h1>
                    <p className="text-zinc-400 text-base max-w-lg mx-auto leading-relaxed">
                        {data.companyShortName ? (
                            <>
                                <span className="text-white font-semibold">{data.companyShortName}</span> {t.onboarding.ready.description.replace("{name}", "")}
                            </>
                        ) : (
                            t.onboarding.ready.descriptionDefault
                        )}
                    </p>
                </motion.div>

                {/* 功能列表 - 极简风格 */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4 }}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left max-w-lg mx-auto"
                >
                    {t.onboarding.ready.items.map((item, index) => (
                        <div key={index} className="flex items-center gap-3 p-3 rounded-xl bg-white/5 border border-white/5">
                            <span className="shrink-0 w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                                ✓
                            </span>
                            <span className="text-zinc-300">{item}</span>
                        </div>
                    ))}
                </motion.div>
            </div>
        </OnboardingLayout>
    )
}
