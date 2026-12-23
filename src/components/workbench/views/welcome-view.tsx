'use client'

import * as React from 'react'
import { Building2, Loader2, ArrowRight } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createWorkspace } from '@/app/actions/workspace'
import { useUIStore } from '@/stores/ui-store'
import { useRouter } from 'next/navigation'
import { JumpingTextLoader } from '@/components/ui/jumping-text-loader'
import { useLanguage } from '@/components/marketing/language-provider'

export function WelcomeView() {
    const router = useRouter()
    const { setAvailableTeams, availableTeams, switchContext } = useUIStore()
    const { t } = useLanguage()

    const [workspaceName, setWorkspaceName] = React.useState('')
    const [shortName, setShortName] = React.useState('')
    const [isLoading, setIsLoading] = React.useState(false)
    const [error, setError] = React.useState('')

    // 自动生成简称
    const handleNameChange = (name: string) => {
        setWorkspaceName(name)
        if (!shortName || (shortName && workspaceName && shortName === workspaceName.slice(0, 6))) {
            const generated = name.replace(/有限公司|公司|工作室|团队|设计|科技/g, "").slice(0, 6)
            if (generated) {
                setShortName(generated)
            }
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!workspaceName.trim()) {
            setError(t.onboarding.company.nameLabel) // Using simpler validation message or assume user inputs correctly
            return
        }

        setIsLoading(true)
        setError('')

        try {
            const result = await createWorkspace({
                name: shortName.trim(),
                displayName: workspaceName.trim(),
                slug: shortName.trim() || undefined
            })

            if (result.success && result.workspace) {
                // 更新工作空间列表
                setAvailableTeams([...availableTeams, result.workspace])
                // 切换到新创建的工作空间
                switchContext({
                    type: 'TEAM',
                    workspaceId: result.workspace.id,
                    workspaceName: result.workspace.name,
                    role: 'OWNER',
                })
                // 刷新页面以加载新的工作空间
                router.refresh()
            } else {
                setError(result.message || '创建失败')
                setIsLoading(false)
            }
        } catch (err) {
            setError('创建失败，请稍后重试')
            setIsLoading(false)
        }
    }

    if (isLoading) {
        return <JumpingTextLoader text="Creating..." />
    }

    return (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-zinc-950 p-4">
            <div className="space-y-16 max-w-xl mx-auto text-center w-full">

                {/* 头部区域 */}
                <div className="space-y-4">
                    <motion.div
                        initial={{ y: 20, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ duration: 0.5, delay: 0.1 }}
                        className="space-y-4"
                    >
                        <h2 className="text-[28px] font-bold text-white">
                            {t.onboarding.company.title}
                        </h2>
                        <p className="text-zinc-400 text-base">
                            {t.onboarding.company.description}
                        </p>
                    </motion.div>
                </div>

                {/* 表单区域 */}
                <motion.form
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ duration: 0.5, delay: 0.2 }}
                    onSubmit={handleSubmit}
                    className="space-y-6 text-left"
                >
                    {/* 企业全称 */}
                    <div className="space-y-2">
                        <Label htmlFor="workspace-name" className="text-zinc-300 ml-1">
                            {t.onboarding.company.nameLabel}
                        </Label>
                        <Input
                            id="workspace-name"
                            value={workspaceName}
                            onChange={(e) => handleNameChange(e.target.value)}
                            className="h-16 rounded-2xl bg-white/5 border-white/10 text-white placeholder:text-zinc-600 focus:border-blue-500 focus:ring-blue-500/20 text-lg px-6 transition-all"
                            autoFocus
                        />
                    </div>

                    {/* 简称输入 */}
                    <div className="space-y-2">
                        <Label htmlFor="short-name" className="text-zinc-300 ml-1">
                            {t.onboarding.company.shortNameLabel}
                        </Label>
                        <Input
                            id="short-name"
                            value={shortName}
                            onChange={(e) => setShortName(e.target.value)}
                            className="h-16 rounded-2xl bg-white/5 border-white/10 text-white placeholder:text-zinc-600 focus:border-blue-500 focus:ring-blue-500/20 text-lg px-6 transition-all"
                        />
                    </div>

                    {/* 错误提示 */}
                    <AnimatePresence>
                        {error && (
                            <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                className="text-red-400 text-sm text-center bg-red-500/10 py-2 rounded-lg"
                            >
                                {error}
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* 预览效果 */}
                    <AnimatePresence>
                        {shortName && (
                            <motion.div
                                initial={{ opacity: 0, height: 0, marginTop: 0 }}
                                animate={{ opacity: 1, height: "auto", marginTop: 24 }}
                                exit={{ opacity: 0, height: 0, marginTop: 0 }}
                                className="overflow-hidden"
                            >
                                <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-center">
                                    <p className="text-blue-300">
                                        {t.onboarding.company.preview}
                                        <span className="font-bold ml-2 text-blue-200 text-lg">{shortName}</span>
                                    </p>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <Button
                        type="submit"
                        disabled={isLoading}
                        className="w-full h-14 text-lg font-medium bg-white text-black hover:bg-zinc-200 rounded-xl transition-all shadow-lg hover:shadow-white/10 mt-6"
                    >
                        {t.onboarding.company.next}
                        <ArrowRight className="ml-2 h-5 w-5" />
                    </Button>
                </motion.form>
            </div>
        </div>
    )
}
