'use client'

import * as React from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Check, Sparkles, Building2, Zap, Crown, ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePricingPlans } from '@/hooks/use-pricing-plans'

interface UpgradePlanDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
}

const planIcons = [Sparkles, Zap, Crown, Building2]

const planAccents = [
    {
        border: 'border-border/60',
        bg: 'bg-transparent',
        iconBg: 'bg-muted',
        iconColor: 'text-muted-foreground',
        checkColor: 'text-muted-foreground',
        buttonClass: '',
        badge: null,
        glowClass: '',
    },
    {
        border: 'border-blue-500/30',
        bg: 'bg-gradient-to-b from-blue-500/[0.04] to-transparent',
        iconBg: 'bg-blue-500/10',
        iconColor: 'text-blue-500',
        checkColor: 'text-blue-500',
        buttonClass: 'bg-blue-500 hover:bg-blue-600 text-white shadow-md shadow-blue-500/20',
        badge: '推荐',
        glowClass: 'ring-1 ring-blue-500/20',
    },
    {
        border: 'border-purple-500/30',
        bg: 'bg-gradient-to-b from-purple-500/[0.04] to-transparent',
        iconBg: 'bg-purple-500/10',
        iconColor: 'text-purple-500',
        checkColor: 'text-purple-500',
        buttonClass: 'bg-purple-500 hover:bg-purple-600 text-white shadow-md shadow-purple-500/20',
        badge: '团队',
        glowClass: 'ring-1 ring-purple-500/20',
    },
    {
        border: 'border-orange-500/30',
        bg: 'bg-gradient-to-b from-orange-500/[0.04] to-transparent',
        iconBg: 'bg-orange-500/10',
        iconColor: 'text-orange-500',
        checkColor: 'text-orange-500',
        buttonClass: 'bg-orange-500 hover:bg-orange-600 text-white shadow-md shadow-orange-500/20',
        badge: '定制',
        glowClass: 'ring-1 ring-orange-500/20',
    },
]

export function UpgradePlanDialog({ open, onOpenChange }: UpgradePlanDialogProps) {
    const plans = usePricingPlans('cn')

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[600px] w-[800px]! max-w-[800px]! flex-col gap-0 overflow-hidden border-border/40 p-0 shadow-2xl" showCloseButton={true}>
                {/* Header */}
                <div className="px-8 pt-7 pb-3">
                    <DialogHeader className="space-y-1">
                        <DialogTitle className="text-[24px] font-bold text-center tracking-tight">
                            升级您的套餐
                        </DialogTitle>
                        <DialogDescription className="text-center text-muted-foreground text-[14px]">
                            选择适合您的计划，解锁更多高级功能
                        </DialogDescription>
                    </DialogHeader>
                </div>

                {/* Plans Grid - 4 columns */}
                <div className="flex min-h-0 flex-1 px-6 pb-6 pt-4">
                    <div className="grid flex-1 grid-cols-4 gap-3.5">
                        {plans.map((plan, index) => {
                            const accent = planAccents[index]
                            const Icon = planIcons[index]
                            const isPopular = index === 1

                            return (
                                <div
                                    key={plan.name}
                                    className={cn(
                                        'relative flex min-h-0 flex-col rounded-xl border p-4 transition-all duration-300',
                                        accent.border,
                                        accent.bg,
                                        accent.glowClass,
                                        isPopular && 'scale-[1.02] shadow-lg',
                                        'hover:shadow-md hover:-translate-y-0.5'
                                    )}
                                >
                                    {/* Badge */}
                                    {accent.badge && (
                                        <div className={cn(
                                            'absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white',
                                            index === 1 ? 'bg-blue-500' : index === 2 ? 'bg-purple-500' : 'bg-orange-500'
                                        )}>
                                            {accent.badge}
                                        </div>
                                    )}

                                    {/* Plan Icon & Name */}
                                    <div className="mb-3 flex items-center gap-2.5">
                                        <div className={cn(
                                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                            accent.iconBg
                                        )}>
                                            <Icon className={cn('h-4 w-4', accent.iconColor)} />
                                        </div>
                                        <h3 className="whitespace-nowrap text-[15px] font-semibold leading-tight">{plan.name}</h3>
                                    </div>

                                    {/* Price */}
                                    <div className="mb-2 flex min-h-8 items-end gap-1">
                                        <span className="text-[28px] font-bold leading-none tracking-tight">
                                            {plan.price}
                                        </span>
                                        {plan.period && (
                                            <span className="pb-0.5 text-xs text-muted-foreground">
                                                {plan.period}
                                            </span>
                                        )}
                                    </div>

                                    {/* Description */}
                                    <p className="mb-4 min-h-[58px] text-[12px] leading-[1.65] text-muted-foreground">
                                        {plan.description}
                                    </p>

                                    {/* Divider */}
                                    <div className="h-px bg-border/50 mb-3" />

                                    {/* Features */}
                                    <ul className="mb-4 flex-1 space-y-2.5">
                                        {plan.features.map((feature, fi) => (
                                            <li key={fi} className="flex items-start gap-2">
                                                <Check className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', accent.checkColor)} strokeWidth={2.5} />
                                                <span className="text-[12.5px] leading-[1.45] text-foreground/80">{feature}</span>
                                            </li>
                                        ))}
                                    </ul>

                                    {/* CTA Button */}
                                    {index === 0 ? (
                                        <Button
                                            variant="outline"
                                            className="w-full h-9 rounded-lg text-[12.5px] font-medium"
                                            disabled
                                        >
                                            当前方案
                                        </Button>
                                    ) : (
                                        <Button
                                            className={cn(
                                                'w-full h-9 rounded-lg text-[12.5px] font-medium transition-all duration-200 group',
                                                accent.buttonClass
                                            )}
                                        >
                                            {plan.cta}
                                            <ArrowRight className="h-3.5 w-3.5 ml-1 transition-transform group-hover:translate-x-0.5" />
                                        </Button>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}
