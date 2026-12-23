"use client"

import * as React from "react"
import { motion } from "framer-motion"
import { Command } from "lucide-react"

// ============================================
// AI 快捷键演示组件
// 展示 ⌘+K 唤起 AI 助手的动画
// ============================================

export function AiShortcutDemo() {
    const [step, setStep] = React.useState(0)

    React.useEffect(() => {
        // 循环播放演示动画
        const sequence = [
            { delay: 500, nextStep: 1 },   // 显示键盘按键
            { delay: 1500, nextStep: 2 },  // 显示 AI 输入框
            { delay: 3000, nextStep: 0 },  // 重置循环
        ]

        if (step < sequence.length) {
            const timer = setTimeout(() => {
                setStep(sequence[step].nextStep)
            }, sequence[step].delay)
            return () => clearTimeout(timer)
        }
    }, [step])

    return (
        <div className="relative w-full aspect-video max-w-lg mx-auto rounded-xl overflow-hidden bg-zinc-800/50 border border-white/10">
            {/* 模拟的应用界面背景 */}
            <div className="absolute inset-0 p-4">
                {/* 模拟侧边栏 */}
                <div className="absolute left-0 top-0 bottom-0 w-12 bg-zinc-900/80 border-r border-white/10" />

                {/* 模拟内容区域 */}
                <div className="ml-14 h-full flex flex-col gap-2">
                    {/* 模拟标题栏 */}
                    <div className="h-8 bg-zinc-700/30 rounded-md w-1/3" />
                    {/* 模拟内容行 */}
                    <div className="h-4 bg-zinc-700/20 rounded w-2/3" />
                    <div className="h-4 bg-zinc-700/20 rounded w-1/2" />
                    <div className="h-4 bg-zinc-700/20 rounded w-3/4" />
                </div>
            </div>

            {/* 键盘按键演示 */}
            <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{
                    opacity: step >= 1 ? 1 : 0,
                    scale: step >= 1 ? 1 : 0.8,
                }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-2"
            >
                {step === 1 && (
                    <>
                        <motion.div
                            initial={{ scale: 0.9 }}
                            animate={{ scale: [0.9, 1.1, 1] }}
                            transition={{ duration: 0.3 }}
                            className="px-4 py-3 rounded-lg bg-zinc-700 border border-zinc-600 shadow-lg flex items-center gap-1"
                        >
                            <Command className="h-5 w-5 text-zinc-300" />
                        </motion.div>
                        <span className="text-2xl text-zinc-400 font-light">+</span>
                        <motion.div
                            initial={{ scale: 0.9 }}
                            animate={{ scale: [0.9, 1.1, 1] }}
                            transition={{ duration: 0.3, delay: 0.1 }}
                            className="px-5 py-3 rounded-lg bg-zinc-700 border border-zinc-600 shadow-lg"
                        >
                            <span className="text-xl font-medium text-zinc-200">K</span>
                        </motion.div>
                    </>
                )}
            </motion.div>

            {/* AI 输入框弹出演示 */}
            <motion.div
                initial={{ opacity: 0, y: 20, scale: 0.95 }}
                animate={{
                    opacity: step === 2 ? 1 : 0,
                    y: step === 2 ? 0 : 20,
                    scale: step === 2 ? 1 : 0.95,
                }}
                transition={{ type: "spring", stiffness: 300, damping: 25 }}
                className="absolute bottom-6 left-1/2 -translate-x-1/2 w-[85%]"
            >
                <div className="relative">
                    {/* 光晕效果 */}
                    <div className="absolute -inset-1 bg-linear-to-r from-blue-500/20 via-purple-500/20 to-cyan-500/20 rounded-2xl blur-lg" />

                    {/* 输入框 */}
                    <div className="relative bg-zinc-900/95 backdrop-blur-xl border border-white/20 rounded-xl p-4 shadow-2xl">
                        <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-linear-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                                <span className="text-white text-sm">✨</span>
                            </div>
                            <div className="flex-1">
                                <motion.div
                                    initial={{ width: 0 }}
                                    animate={{ width: "100%" }}
                                    transition={{ duration: 1.5, delay: 0.3 }}
                                    className="text-zinc-300 text-sm overflow-hidden whitespace-nowrap"
                                >
                                    <span className="text-zinc-500">输入消息询问 AI 助手...</span>
                                </motion.div>
                            </div>
                        </div>
                    </div>
                </div>
            </motion.div>

            {/* 底部提示文字 */}
            <div className="absolute bottom-2 left-0 right-0 text-center">
                <p className="text-xs text-zinc-500">
                    {step === 0 && "演示即将开始..."}
                    {step === 1 && "按下 ⌘+K"}
                    {step === 2 && "AI 助手已唤起"}
                </p>
            </div>
        </div>
    )
}
