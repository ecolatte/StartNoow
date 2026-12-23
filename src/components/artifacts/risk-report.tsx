"use client"

import * as React from "react"
import {
    AlertTriangle,
    CheckCircle2,
    AlertCircle,
    Shield,
    ChevronDown,
    ChevronUp,
    Sparkles,
    Check,
    FileText
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { DEFAULT_TOAST_DURATION_MS } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { motion, AnimatePresence } from "framer-motion"

// ============================================
// Types
// ============================================

interface RiskItem {
    id: string
    severity: 'high' | 'medium' | 'low'
    category: string
    categoryName: string
    quote: string
    issue: string
    recommendation: string
}

interface RiskReportData {
    docId: string
    documentType?: string
    score: number
    summary: string
    risks: RiskItem[]
}

interface LegalRiskReportProps {
    data: RiskReportData
    title?: string
    className?: string
}

// ============================================
// Score Circle Component
// ============================================

function ScoreCircle({ score, size = 120 }: { score: number; size?: number }) {
    const radius = (size - 12) / 2
    const circumference = 2 * Math.PI * radius
    const progress = (score / 100) * circumference

    // Color based on score
    const getColor = () => {
        if (score >= 80) return { stroke: '#22c55e', bg: 'bg-green-500/10', text: 'text-green-500' }
        if (score >= 60) return { stroke: '#eab308', bg: 'bg-yellow-500/10', text: 'text-yellow-500' }
        return { stroke: '#ef4444', bg: 'bg-red-500/10', text: 'text-red-500' }
    }

    const colors = getColor()

    return (
        <div className={cn("relative inline-flex items-center justify-center rounded-full", colors.bg)}
            style={{ width: size, height: size }}
        >
            <svg width={size} height={size} className="transform -rotate-90">
                {/* Background circle */}
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    className="text-zinc-200 dark:text-zinc-800"
                />
                {/* Progress circle */}
                <motion.circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={colors.stroke}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: circumference - progress }}
                    transition={{ duration: 1.5, ease: "easeOut" }}
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <motion.span
                    className={cn("text-3xl font-bold", colors.text)}
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.5, duration: 0.5 }}
                >
                    {score}
                </motion.span>
                <span className="text-xs text-muted-foreground">健康分</span>
            </div>
        </div>
    )
}

// ============================================
// Risk Card Component
// ============================================

interface RiskCardProps {
    risk: RiskItem
    isFixed: boolean
    onApplyFix: () => void
    onHover: (quote: string | null) => void
    isApplying: boolean
}

function RiskCard({ risk, isFixed, onApplyFix, onHover, isApplying }: RiskCardProps) {
    const [isExpanded, setIsExpanded] = React.useState(false)

    const severityConfig = {
        high: {
            label: '高风险',
            color: 'bg-red-500/10 text-red-600 border-red-500/30',
            icon: AlertTriangle,
            badgeClass: 'bg-red-500 hover:bg-red-600'
        },
        medium: {
            label: '中风险',
            color: 'bg-yellow-500/10 text-yellow-600 border-yellow-500/30',
            icon: AlertCircle,
            badgeClass: 'bg-yellow-500 hover:bg-yellow-600'
        },
        low: {
            label: '低风险',
            color: 'bg-blue-500/10 text-blue-600 border-blue-500/30',
            icon: Shield,
            badgeClass: 'bg-blue-500 hover:bg-blue-600'
        },
    }

    const config = severityConfig[risk.severity]
    const Icon = config.icon

    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
                "rounded-lg border p-4 transition-all duration-300",
                isFixed
                    ? "bg-green-50 dark:bg-green-950/30 border-green-300 dark:border-green-800"
                    : config.color
            )}
            onMouseEnter={() => !isFixed && onHover(risk.quote)}
            onMouseLeave={() => onHover(null)}
        >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                    {isFixed ? (
                        <CheckCircle2 className="h-5 w-5 text-green-500 shrink-0" />
                    ) : (
                        <Icon className="h-5 w-5 shrink-0" />
                    )}
                    <div>
                        <div className="flex items-center gap-2">
                            <Badge
                                variant="secondary"
                                className={cn(
                                    "text-xs text-white",
                                    isFixed ? "bg-green-500" : config.badgeClass
                                )}
                            >
                                {isFixed ? '已修复' : config.label}
                            </Badge>
                            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                                {risk.categoryName}
                            </span>
                        </div>
                    </div>
                </div>
                <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0"
                    onClick={() => setIsExpanded(!isExpanded)}
                >
                    {isExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                    ) : (
                        <ChevronDown className="h-4 w-4" />
                    )}
                </Button>
            </div>

            {/* Issue Description */}
            <div className="mt-3 space-y-2">
                <div className="flex items-start gap-2">
                    <span className="text-red-500 shrink-0">❌</span>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        {risk.issue}
                    </p>
                </div>
            </div>

            {/* Expanded Content */}
            <AnimatePresence>
                {isExpanded && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                    >
                        <div className="mt-4 space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-700">
                            {/* Original Quote */}
                            <div>
                                <p className="text-xs font-medium text-zinc-500 mb-1">原文：</p>
                                <p className="text-sm bg-zinc-100 dark:bg-zinc-800 p-2 rounded italic text-zinc-600 dark:text-zinc-400">
                                    "{risk.quote}"
                                </p>
                            </div>

                            {/* Recommendation */}
                            <div>
                                <div className="flex items-start gap-2">
                                    <span className="text-amber-500 shrink-0">💡</span>
                                    <div className="flex-1">
                                        <p className="text-xs font-medium text-zinc-500 mb-1">建议修改为：</p>
                                        <p className="text-sm bg-green-50 dark:bg-green-950/50 p-2 rounded text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800">
                                            "{risk.recommendation}"
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Apply Fix Button */}
            {!isFixed && (
                <div className="mt-4 flex justify-end">
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={onApplyFix}
                        disabled={isApplying}
                        className="gap-2 bg-white dark:bg-zinc-900 hover:bg-green-50 dark:hover:bg-green-950 hover:text-green-600 hover:border-green-300"
                    >
                        {isApplying ? (
                            <>
                                <motion.div
                                    animate={{ rotate: 360 }}
                                    transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                                >
                                    <Sparkles className="h-4 w-4" />
                                </motion.div>
                                应用中...
                            </>
                        ) : (
                            <>
                                <Sparkles className="h-4 w-4" />
                                应用修复
                            </>
                        )}
                    </Button>
                </div>
            )}
        </motion.div>
    )
}

// ============================================
// Main Component
// ============================================

export function LegalRiskReport({ data, title, className }: LegalRiskReportProps) {
    // Track which risks have been fixed
    const [fixedRisks, setFixedRisks] = React.useState<Set<string>>(new Set())
    const [applyingRisk, setApplyingRisk] = React.useState<string | null>(null)

    // Calculate dynamic score based on fixed risks
    const dynamicScore = React.useMemo(() => {
        let baseScore = data.score
        data.risks.forEach(risk => {
            if (fixedRisks.has(risk.id)) {
                // Add back the points that were deducted
                if (risk.severity === 'high') baseScore += 15
                else if (risk.severity === 'medium') baseScore += 8
                else baseScore += 3
            }
        })
        return Math.min(100, baseScore)
    }, [data.score, data.risks, fixedRisks])

    // Risk statistics
    const stats = React.useMemo(() => {
        const unfixed = data.risks.filter(r => !fixedRisks.has(r.id))
        return {
            high: unfixed.filter(r => r.severity === 'high').length,
            medium: unfixed.filter(r => r.severity === 'medium').length,
            low: unfixed.filter(r => r.severity === 'low').length,
            fixed: fixedRisks.size,
            total: data.risks.length
        }
    }, [data.risks, fixedRisks])

    // Apply fix handler
    const handleApplyFix = React.useCallback(async (risk: RiskItem) => {
        setApplyingRisk(risk.id)

        try {
            console.log('[RiskReport] Applying fix for:', risk.categoryName)
            console.log('[RiskReport] Quote:', risk.quote.slice(0, 50) + '...')
            console.log('[RiskReport] DocId:', data.docId)

            // 🆕 先滚动到目标位置并高亮
            console.log('[RiskReport] Dispatching scroll-to-text event...')
            window.dispatchEvent(new CustomEvent('editor-scroll-to-text', {
                detail: { text: risk.quote, highlight: true }
            }))

            // 等待滚动完成
            await new Promise(resolve => setTimeout(resolve, 500))

            // Dispatch event to replace quote with recommendation in the document
            console.log('[RiskReport] Dispatching apply-patch event...')
            window.dispatchEvent(new CustomEvent('ai-apply-patch', {
                detail: {
                    documentId: data.docId,
                    targetContext: risk.quote,
                    replacement: risk.recommendation,
                    matchThreshold: 0.5  // 降低阈值，提高匹配成功率
                }
            }))

            // Wait for the patch to apply, then mark as fixed
            await new Promise(resolve => setTimeout(resolve, 1000))

            setFixedRisks(prev => new Set([...prev, risk.id]))

            // Show success notification
            window.dispatchEvent(new CustomEvent('ai-notification', {
                detail: {
                    type: 'success',
                    title: '已修复',
                    message: `${risk.categoryName} 条款已更新`,
                    duration: DEFAULT_TOAST_DURATION_MS
                }
            }))
        } catch (error) {
            console.error('Apply fix failed:', error)
            window.dispatchEvent(new CustomEvent('ai-notification', {
                detail: {
                    type: 'error',
                    title: '修复失败',
                    message: '请手动修改文档',
                    duration: DEFAULT_TOAST_DURATION_MS
                }
            }))
        } finally {
            setApplyingRisk(null)
        }
    }, [data.docId])

    // Scroll sync handler - emit event to scroll document to quote
    const handleHover = React.useCallback((quote: string | null) => {
        if (quote) {
            window.dispatchEvent(new CustomEvent('editor-scroll-to-text', {
                detail: { text: quote, highlight: true }
            }))
        } else {
            window.dispatchEvent(new CustomEvent('editor-clear-highlight', {}))
        }
    }, [])

    // Sort risks by severity
    const sortedRisks = React.useMemo(() => {
        const severityOrder = { high: 0, medium: 1, low: 2 }
        return [...data.risks].sort((a, b) => {
            // Fixed items go to bottom
            const aFixed = fixedRisks.has(a.id)
            const bFixed = fixedRisks.has(b.id)
            if (aFixed !== bFixed) return aFixed ? 1 : -1
            // Then sort by severity
            return severityOrder[a.severity] - severityOrder[b.severity]
        })
    }, [data.risks, fixedRisks])

    return (
        <div className={cn("flex flex-col h-full overflow-hidden bg-white dark:bg-zinc-950", className)}>
            {/* Header */}
            <div className="shrink-0 border-b border-zinc-200 dark:border-zinc-800 p-6">
                <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 rounded-lg bg-blue-500/10">
                        <FileText className="h-5 w-5 text-blue-500" />
                    </div>
                    <div>
                        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                            {title || "合同风险评估报告"}
                        </h2>
                        {data.documentType && (
                            <p className="text-sm text-muted-foreground">
                                文档类型：{data.documentType}
                            </p>
                        )}
                    </div>
                </div>

                {/* Score and Stats */}
                <div className="flex items-center gap-8">
                    <ScoreCircle score={dynamicScore} />

                    <div className="flex-1 space-y-2">
                        <p className="text-sm text-zinc-600 dark:text-zinc-400">
                            {data.summary}
                        </p>

                        <div className="flex flex-wrap gap-2">
                            {stats.high > 0 && (
                                <Badge variant="destructive" className="gap-1">
                                    <AlertTriangle className="h-3 w-3" />
                                    {stats.high} 高风险
                                </Badge>
                            )}
                            {stats.medium > 0 && (
                                <Badge variant="secondary" className="gap-1 bg-yellow-500/10 text-yellow-600 border-yellow-500/30">
                                    <AlertCircle className="h-3 w-3" />
                                    {stats.medium} 中风险
                                </Badge>
                            )}
                            {stats.low > 0 && (
                                <Badge variant="secondary" className="gap-1 bg-blue-500/10 text-blue-600 border-blue-500/30">
                                    <Shield className="h-3 w-3" />
                                    {stats.low} 低风险
                                </Badge>
                            )}
                            {stats.fixed > 0 && (
                                <Badge variant="secondary" className="gap-1 bg-green-500/10 text-green-600 border-green-500/30">
                                    <Check className="h-3 w-3" />
                                    {stats.fixed} 已修复
                                </Badge>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Risk List - 使用 overflow-auto 替代 ScrollArea */}
            <div className="flex-1 min-h-0 overflow-auto">
                <div className="p-6 space-y-4">
                    {sortedRisks.length === 0 ? (
                        <div className="text-center py-12">
                            <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto mb-4" />
                            <p className="text-lg font-medium text-zinc-900 dark:text-zinc-100">
                                未发现风险条款
                            </p>
                            <p className="text-sm text-muted-foreground">
                                该合同条款整体较为公平
                            </p>
                        </div>
                    ) : (
                        sortedRisks.map(risk => (
                            <RiskCard
                                key={risk.id}
                                risk={risk}
                                isFixed={fixedRisks.has(risk.id)}
                                onApplyFix={() => handleApplyFix(risk)}
                                onHover={handleHover}
                                isApplying={applyingRisk === risk.id}
                            />
                        ))
                    )}
                </div>
            </div>

            {/* Footer with progress */}
            {stats.total > 0 && (
                <div className="shrink-0 border-t border-zinc-200 dark:border-zinc-800 p-4">
                    <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">
                            修复进度
                        </span>
                        <span className="font-medium">
                            {stats.fixed} / {stats.total}
                        </span>
                    </div>
                    <div className="mt-2 h-2 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                        <motion.div
                            className="h-full bg-gradient-to-r from-green-500 to-emerald-500"
                            initial={{ width: 0 }}
                            animate={{ width: `${(stats.fixed / stats.total) * 100}%` }}
                            transition={{ duration: 0.5, ease: "easeOut" }}
                        />
                    </div>
                </div>
            )}
        </div>
    )
}
