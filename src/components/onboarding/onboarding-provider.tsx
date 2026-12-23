"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { ArrowLeft, ArrowRight, Sparkles, Building2, Command, Rocket } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useLanguage } from "@/components/marketing/language-provider"

// ============================================
// 引导数据类型
// ============================================

export interface OnboardingData {
    companyName: string
    companyShortName: string
}

interface OnboardingContextType {
    currentStep: number
    totalSteps: number
    data: OnboardingData
    updateData: (partial: Partial<OnboardingData>) => void
    nextStep: () => void
    prevStep: () => void
    canGoNext: boolean
    setCanGoNext: (value: boolean) => void
    isSubmitting: boolean
    setIsSubmitting: (value: boolean) => void
}

const OnboardingContext = React.createContext<OnboardingContextType | null>(null)

export function useOnboarding() {
    const context = React.useContext(OnboardingContext)
    if (!context) {
        throw new Error("useOnboarding must be used within an OnboardingProvider")
    }
    return context
}

// ============================================
// 引导 Provider
// ============================================

interface OnboardingProviderProps {
    children: React.ReactNode
    onComplete: (data: OnboardingData) => Promise<void | boolean>
}

export function OnboardingProvider({ children, onComplete }: OnboardingProviderProps) {
    const [currentStep, setCurrentStep] = React.useState(0)
    const [data, setData] = React.useState<OnboardingData>({
        companyName: "",
        companyShortName: "",
    })
    const [canGoNext, setCanGoNext] = React.useState(false)
    const [isSubmitting, setIsSubmitting] = React.useState(false)

    const totalSteps = 4 // 欢迎、企业信息、AI演示、准备就绪

    const updateData = React.useCallback((partial: Partial<OnboardingData>) => {
        setData(prev => ({ ...prev, ...partial }))
    }, [])

    const nextStep = React.useCallback(async () => {
        if (currentStep === totalSteps - 1) {
            // 最后一步，完成引导
            setIsSubmitting(true)
            try {
                const shouldKeepLoading = await onComplete(data)
                // 如果返回 true，说明正在跳转或需要保持 loading 状态
                if (shouldKeepLoading !== true) {
                    setIsSubmitting(false)
                }
            } catch (error) {
                console.error("Onboarding completion error:", error)
                setIsSubmitting(false)
            }
        } else {
            setCurrentStep(prev => Math.min(prev + 1, totalSteps - 1))
            setCanGoNext(false) // 重置下一步按钮状态
        }
    }, [currentStep, totalSteps, data, onComplete])

    const prevStep = React.useCallback(() => {
        setCurrentStep(prev => Math.max(prev - 1, 0))
    }, [])

    return (
        <OnboardingContext.Provider
            value={{
                currentStep,
                totalSteps,
                data,
                updateData,
                nextStep,
                prevStep,
                canGoNext,
                setCanGoNext,
                isSubmitting,
                setIsSubmitting,
            }}
        >
            {children}
        </OnboardingContext.Provider>
    )
}

// ============================================
// 步骤指示器
// ============================================

interface StepIndicatorProps {
    currentStep: number
    totalSteps: number
}

export function StepIndicator({ currentStep, totalSteps }: StepIndicatorProps) {
    return (
        <div className="flex items-center justify-center gap-2">
            {Array.from({ length: totalSteps }).map((_, index) => (
                <div
                    key={index}
                    className={cn(
                        "w-2 h-2 rounded-full transition-all duration-300",
                        index === currentStep
                            ? "bg-blue-500 scale-125"
                            : index < currentStep
                                ? "bg-blue-400/60"
                                : "bg-zinc-600"
                    )}
                />
            ))}
        </div>
    )
}

// ============================================
// 引导布局容器
// ============================================

interface OnboardingLayoutProps {
    children: React.ReactNode
    showBackButton?: boolean
    nextButtonText?: string
    nextButtonIcon?: React.ReactNode
}

export function OnboardingLayout({
    children,
    showBackButton = true,
    nextButtonText,
    nextButtonIcon = <ArrowRight className="h-4 w-4 ml-2" />,
}: OnboardingLayoutProps) {
    const { currentStep, totalSteps, nextStep, prevStep, canGoNext, isSubmitting } = useOnboarding()
    const { t } = useLanguage()

    return (
        <div className="w-full max-w-4xl mx-auto px-4">
            {/* 内容区域 */}
            <div className="min-h-[60vh] flex flex-col justify-center items-center py-8">
                <div className="w-full">
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={currentStep}
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 1.05, y: -10 }}
                            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                            className="w-full"
                        >
                            {children}
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>

            {/* 底部导航 - 参考图样式：Back (左) ... (中) Next (右) */}
            <div className="mt-8 flex items-center justify-between relative max-w-3xl mx-auto px-6">
                {/* 左侧：返回按钮 */}
                <div className="w-32 flex justify-start">
                    {showBackButton && currentStep > 0 ? (
                        <Button
                            variant="ghost"
                            onClick={prevStep}
                            className="text-zinc-500 hover:text-white hover:bg-white/5 px-4 font-normal transition-all"
                        >
                            <ArrowLeft className="h-4 w-4 mr-2" />
                            {t.onboarding.company.back}
                        </Button>
                    ) : (
                        <div />
                    )}
                </div>

                {/* 中间：步骤指示器 */}
                <StepIndicator currentStep={currentStep} totalSteps={totalSteps} />

                {/* 右侧：下一步按钮 */}
                <div className="w-32 flex justify-end">
                    <Button
                        onClick={nextStep}
                        disabled={!canGoNext || isSubmitting}
                        size="lg"
                        className={cn(
                            "min-w-[120px] transition-all duration-300 rounded-xl",
                            isSubmitting ? "bg-zinc-800 text-zinc-500 cursor-not-allowed" : "bg-white text-black hover:bg-zinc-200 hover:scale-105 active:scale-95 font-medium shadow-xl shadow-white/5"
                        )}
                    >
                        {isSubmitting ? (
                            <span className="animate-pulse">{t.onboarding.company.processing}</span>
                        ) : (
                            <>
                                {nextButtonText || t.onboarding.company.next}
                                {nextButtonIcon}
                            </>
                        )}
                    </Button>
                </div>
            </div>
        </div>
    )
}

// ============================================
// 步骤图标配置
// ============================================

export const STEP_ICONS = [
    { icon: Sparkles, label: "欢迎" },
    { icon: Building2, label: "团队信息" },
    { icon: Command, label: "AI 快捷键" },
    { icon: Rocket, label: "准备就绪" },
]
