'use client'

import * as React from 'react'
import {
    AlertTriangle,
    CheckCircle2,
    AlertCircle,
    Shield,
    ChevronDown,
    ChevronUp,
    Sparkles,
    Check,
    FileText,
    User,
    Building2,
    RefreshCw
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { DEFAULT_TOAST_DURATION_MS } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { motion, AnimatePresence } from 'framer-motion'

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
    partyRole?: 'party_a' | 'party_b'
    partyRoleName?: string
    score: number
    summary: string
    risks: RiskItem[]
}

interface InlineRiskReportProps {
    data: RiskReportData
    title?: string
    className?: string
    onSwitchRole?: (newRole: 'party_a' | 'party_b') => void
}

// ============================================
// Compact Score Circle - CarPlay Style
// ============================================

function CompactScoreCircle({ score, size = 48 }: { score: number; size?: number }) {
    const strokeWidth = 5
    const radius = (size - strokeWidth) / 2
    const circumference = 2 * Math.PI * radius
    const progress = (score / 100) * circumference

    // CarPlay 风格：简洁、高对比度的颜色
    const getColorConfig = () => {
        if (score >= 80) return {
            gradientId: 'carplayGreen',
            colors: ['#34D399', '#10B981'], // 翠绿渐变
            textColor: '#10B981',
        }
        if (score >= 60) return {
            gradientId: 'carplayYellow',
            colors: ['#FBBF24', '#F59E0B'], // 琥珀渐变
            textColor: '#F59E0B',
        }
        return {
            gradientId: 'carplayRed',
            colors: ['#F87171', '#EF4444'], // 红色渐变
            textColor: '#EF4444',
        }
    }

    const colorConfig = getColorConfig()

    return (
        <div
            className="relative inline-flex items-center justify-center shrink-0"
            style={{ width: size, height: size }}
        >
            <svg
                width={size}
                height={size}
                className="transform -rotate-90"
                style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.1))' }}
            >
                <defs>
                    <linearGradient id={colorConfig.gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor={colorConfig.colors[0]} />
                        <stop offset="100%" stopColor={colorConfig.colors[1]} />
                    </linearGradient>
                </defs>

                {/* 背景轨道 - CarPlay 风格的浅灰色 */}
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    strokeWidth={strokeWidth}
                    className="stroke-zinc-200 dark:stroke-zinc-700/60"
                    strokeLinecap="round"
                />

                {/* 进度圆环 */}
                <motion.circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={`url(#${colorConfig.gradientId})`}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: circumference - progress }}
                    transition={{ duration: 0.8, ease: [0.32, 0.72, 0, 1] }}
                />
            </svg>

            {/* 中心数字 - CarPlay 风格的大号清晰数字 */}
            <div className="absolute inset-0 flex items-center justify-center">
                <span
                    className="text-[15px] font-semibold tabular-nums tracking-tight"
                    style={{ color: colorConfig.textColor }}
                >
                    {score}
                </span>
            </div>
        </div>
    )
}


// ============================================
// Compact Risk Card
// ============================================

interface CompactRiskCardProps {
    risk: RiskItem
    isFixed: boolean
    onApplyFix: () => void
    onClick: () => void
    isApplying: boolean
    isSelected: boolean
}

function CompactRiskCard({ risk, isFixed, onApplyFix, onClick, isApplying, isSelected }: CompactRiskCardProps) {
    const [isExpanded, setIsExpanded] = React.useState(false)

    const severityConfig = {
        high: {
            label: '高',
            badgeClass: 'bg-red-500 hover:bg-red-600'
        },
        medium: {
            label: '中',
            badgeClass: 'bg-yellow-500 hover:bg-yellow-600'
        },
        low: {
            label: '低',
            badgeClass: 'bg-blue-500 hover:bg-blue-600'
        },
    }

    const config = severityConfig[risk.severity]

    const handleCardClick = (e: React.MouseEvent) => {
        // 阻止点击按钮时触发定位
        if ((e.target as HTMLElement).closest('button')) return
        onClick()
    }

    return (
        <motion.div
            layout
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
                "rounded-lg px-2.5 py-2 transition-all duration-200 cursor-pointer",
                "bg-zinc-100 dark:bg-zinc-800/50",
                isFixed && "bg-green-50 dark:bg-green-950/30",
                isSelected && "ring-1 ring-blue-500/50 shadow-[0_0_12px_-3px_rgba(59,130,246,0.2)] bg-blue-50/50 dark:bg-blue-900/10"
            )}
            onClick={handleCardClick}
        >
            {/* Header Row */}
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Badge
                        variant="secondary"
                        className={cn(
                            "text-[10px] px-1.5 py-0 h-4 min-h-0 text-white shrink-0 font-normal",
                            isFixed ? "bg-green-500" : config.badgeClass
                        )}
                    >
                        {isFixed ? <Check className="h-2.5 w-2.5" /> : config.label}
                    </Badge>
                    <span className="font-medium text-zinc-700 dark:text-zinc-300 truncate" style={{ fontSize: '13px' }}>
                        {risk.categoryName}
                    </span>
                </div>

                {/* Apply Fix Button - Moved to header */}
                {!isFixed && (
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                            e.stopPropagation()
                            onApplyFix()
                        }}
                        disabled={isApplying}
                        className="h-6 text-xs px-1.5 shrink-0 text-blue-500 hover:text-blue-600 hover:bg-transparent"
                    >
                        {isApplying ? '修复中...' : '修复'}
                    </Button>
                )}

                <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0 shrink-0"
                    onClick={(e) => {
                        e.stopPropagation()
                        setIsExpanded(!isExpanded)
                    }}
                >
                    {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-zinc-400" />
                    ) : (
                        <ChevronDown className="h-4 w-4 text-zinc-400" />
                    )}
                </Button>
            </div>

            {/* Issue Description - Always visible */}
            <p className="mt-1.5 text-zinc-600 dark:text-zinc-400 line-clamp-2" style={{ fontSize: '13px' }}>
                {risk.issue}
            </p>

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
                        <div className="mt-3 space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-700">
                            {/* Original Quote */}
                            <div>
                                <p className="text-xs text-zinc-500 mb-1">原文：</p>
                                <p className="text-xs bg-zinc-100 dark:bg-zinc-800 p-2 rounded italic text-zinc-600 dark:text-zinc-400">
                                    "{risk.quote}"
                                </p>
                            </div>

                            {/* Recommendation */}
                            <div>
                                <p className="text-xs text-zinc-500 mb-1">💡 建议修改为：</p>
                                <p className="text-xs bg-green-50 dark:bg-green-950/50 p-2 rounded text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800">
                                    "{risk.recommendation}"
                                </p>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    )
}

// ============================================
// Main Component
// ============================================

export function InlineRiskReport({ data, title, className, onSwitchRole }: InlineRiskReportProps) {
    const [isExpanded, setIsExpanded] = React.useState(true)
    const [fixedRisks, setFixedRisks] = React.useState<Set<string>>(new Set())
    const [applyingRisk, setApplyingRisk] = React.useState<string | null>(null)
    const [selectedRiskId, setSelectedRiskId] = React.useState<string | null>(null)

    // Calculate dynamic score - 全部修复后达到100分
    const dynamicScore = React.useMemo(() => {
        // 计算所有风险的总权重
        const getTotalWeight = () => {
            let total = 0
            data.risks.forEach(risk => {
                if (risk.severity === 'high') total += 20
                else if (risk.severity === 'medium') total += 10
                else total += 5
            })
            return total
        }

        // 计算已修复风险的权重
        const getFixedWeight = () => {
            let fixed = 0
            data.risks.forEach(risk => {
                if (fixedRisks.has(risk.id)) {
                    if (risk.severity === 'high') fixed += 20
                    else if (risk.severity === 'medium') fixed += 10
                    else fixed += 5
                }
            })
            return fixed
        }

        const totalWeight = getTotalWeight()
        const fixedWeight = getFixedWeight()

        // 如果没有风险，直接返回100分
        if (totalWeight === 0) return 100

        // 基础分 = 初始分数，最终目标是100分
        // 修复进度 = 已修复权重 / 总权重
        // 动态分数 = 初始分数 + (100 - 初始分数) * 修复进度
        const progress = fixedWeight / totalWeight
        const score = Math.round(data.score + (100 - data.score) * progress)

        return Math.min(100, score)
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

    // Handle click to scroll to quote in document
    const handleRiskClick = React.useCallback((risk: RiskItem) => {
        setSelectedRiskId(risk.id)
        window.dispatchEvent(new CustomEvent('editor-scroll-to-text', {
            detail: { text: risk.quote, highlight: true }
        }))
        // 3秒后清除选中状态
        setTimeout(() => setSelectedRiskId(null), 3000)
    }, [])

    // Apply fix handler
    const handleApplyFix = React.useCallback(async (risk: RiskItem) => {
        setApplyingRisk(risk.id)

        try {
            // 先滚动到目标位置
            window.dispatchEvent(new CustomEvent('editor-scroll-to-text', {
                detail: { text: risk.quote, highlight: true }
            }))

            await new Promise(resolve => setTimeout(resolve, 500))

            // 执行替换
            window.dispatchEvent(new CustomEvent('ai-apply-patch', {
                detail: {
                    documentId: data.docId,
                    targetContext: risk.quote,
                    replacement: risk.recommendation,
                    matchThreshold: 0.5
                }
            }))

            await new Promise(resolve => setTimeout(resolve, 1000))

            setFixedRisks(prev => new Set([...prev, risk.id]))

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

    // Sort risks by severity
    const sortedRisks = React.useMemo(() => {
        const severityOrder = { high: 0, medium: 1, low: 2 }
        return [...data.risks].sort((a, b) => {
            const aFixed = fixedRisks.has(a.id)
            const bFixed = fixedRisks.has(b.id)
            if (aFixed !== bFixed) return aFixed ? 1 : -1
            return severityOrder[a.severity] - severityOrder[b.severity]
        })
    }, [data.risks, fixedRisks])

    const oppositeRole = data.partyRole === 'party_a' ? 'party_b' : 'party_a'
    const oppositeRoleName = data.partyRole === 'party_a' ? '乙方' : '甲方'

    return (
        <div className={cn(
            "rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden",
            className
        )}>
            {/* Header - Always visible */}
            <div
                className="flex items-center gap-3 pt-3 px-3 pb-3 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
                onClick={() => setIsExpanded(!isExpanded)}
            >
                <CompactScoreCircle score={dynamicScore} />

                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-sm text-zinc-800 dark:text-zinc-200 truncate">
                            {title || "合同风险评估"}
                        </span>
                        {data.partyRoleName && (
                            <Badge variant="outline" className="text-xs shrink-0 font-normal text-zinc-500 border-zinc-200 dark:border-zinc-800">
                                {data.partyRoleName}
                            </Badge>
                        )}
                    </div>

                    {/* Stats badges */}
                    <div className="flex flex-wrap gap-1">
                        {stats.high > 0 && (
                            <Badge variant="destructive" className="gap-0.5 text-xs h-5">
                                <AlertTriangle className="h-3 w-3" />
                                {stats.high}
                            </Badge>
                        )}
                        {stats.medium > 0 && (
                            <Badge className="gap-0.5 text-xs h-5 bg-yellow-500/10 text-yellow-600 border-yellow-500/30">
                                <AlertCircle className="h-3 w-3" />
                                {stats.medium}
                            </Badge>
                        )}
                        {stats.low > 0 && (
                            <Badge className="gap-0.5 text-xs h-5 bg-blue-500/10 text-blue-600 border-blue-500/30">
                                <Shield className="h-3 w-3" />
                                {stats.low}
                            </Badge>
                        )}
                        {stats.fixed > 0 && (
                            <Badge className="gap-0.5 text-xs h-5 bg-green-500/10 text-green-600 border-green-500/30">
                                <Check className="h-3 w-3" />
                                {stats.fixed}
                            </Badge>
                        )}
                    </div>
                </div>

                <ChevronDown className={cn(
                    "h-5 w-5 text-zinc-400 transition-transform shrink-0",
                    isExpanded && "rotate-180"
                )} />
            </div>

            {/* Expanded Content */}
            <AnimatePresence>
                {isExpanded && (
                    <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: "auto" }}
                        exit={{ height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                    >
                        <div>
                            {/* Summary */}
                            <div className="px-3 pt-2">
                                <p className="text-zinc-600 dark:text-zinc-400" style={{ fontSize: '13px' }}>
                                    {data.summary}
                                </p>
                                {onSwitchRole && (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="mt-1 h-6 text-xs gap-1"
                                        onClick={() => onSwitchRole(oppositeRole)}
                                    >
                                        <RefreshCw className="h-3 w-3" />
                                        切换至{oppositeRoleName}视角
                                    </Button>
                                )}
                            </div>

                            {/* Risk List */}
                            <div className="p-3 space-y-2 max-h-80 overflow-y-auto">
                                {sortedRisks.length === 0 ? (
                                    <div className="text-center py-6">
                                        <CheckCircle2 className="h-8 w-8 text-green-500 mx-auto mb-2" />
                                        <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                                            未发现风险条款
                                        </p>
                                    </div>
                                ) : (
                                    sortedRisks.map(risk => (
                                        <CompactRiskCard
                                            key={risk.id}
                                            risk={risk}
                                            isFixed={fixedRisks.has(risk.id)}
                                            onApplyFix={() => handleApplyFix(risk)}
                                            onClick={() => handleRiskClick(risk)}
                                            isApplying={applyingRisk === risk.id}
                                            isSelected={selectedRiskId === risk.id}
                                        />
                                    ))
                                )}
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}

export default InlineRiskReport
