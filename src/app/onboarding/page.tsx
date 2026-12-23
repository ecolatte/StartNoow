"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import {
    OnboardingProvider,
    useOnboarding,
    OnboardingData,
    WelcomeStep,
    CompanyInfoStep,
    AiShortcutStep,
    ReadyStep,
} from "@/components/onboarding"
import { completeOnboarding } from "@/app/actions/onboarding"
import { JumpingTextLoader } from "@/components/ui/jumping-text-loader"

export default function OnboardingPage() {
    const router = useRouter()
    const { data: session, update: updateSession, status } = useSession()

    // 检查用户是否已完成引导
    React.useEffect(() => {
        // 如果用户已完成引导，重定向到 dashboard
        if (session?.user && (session.user as { onboardingCompleted?: boolean }).onboardingCompleted) {
            router.replace("/dashboard")
        }
    }, [session, router])

    const handleComplete = React.useCallback(async (data: OnboardingData) => {
        try {
            const result = await completeOnboarding({
                companyName: data.companyName,
                companyShortName: data.companyShortName,
            })

            if (result.success) {
                // 更新 session 以反映引导完成状态
                await updateSession({
                    onboardingCompleted: true,
                })
                // 跳转到 dashboard
                router.push("/dashboard")
                // 返回 true 以保持 loading 状态，直到页面跳转
                return true
            } else {
                // 显示错误（可以添加 toast 通知）
                console.error("Onboarding failed:", result.message)
                return false
            }
        } catch (error) {
            console.error("Onboarding error:", error)
            return false
        }
    }, [router, updateSession])

    // 如果还在加载 session 或已完成引导，显示加载动画
    if (status === "loading" || (session?.user && (session.user as { onboardingCompleted?: boolean }).onboardingCompleted)) {
        return <JumpingTextLoader />
    }

    return (
        <OnboardingProvider onComplete={handleComplete}>
            <StepRenderer />
        </OnboardingProvider>
    )
}

// 根据当前步骤渲染对应的组件
function StepRenderer() {
    const { currentStep, isSubmitting } = useOnboarding()

    if (isSubmitting) {
        return <JumpingTextLoader />
    }

    switch (currentStep) {
        case 0:
            return <WelcomeStep />
        case 1:
            return <CompanyInfoStep />
        case 2:
            return <AiShortcutStep />
        case 3:
            return <ReadyStep />
        default:
            return <WelcomeStep />
    }
}
