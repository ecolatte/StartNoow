'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import {
    Loader2,
    CheckCircle2,
    Circle,
    XCircle,
    SkipForward,
} from 'lucide-react'

// ============================================
// Types
// ============================================

export type PlanStepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped'

export interface PlanStep {
    /** 步骤 ID */
    id: string
    /** 执行顺序 */
    order: number
    /** 步骤类型 */
    type: 'skill' | 'tool' | 'sub_plan'
    /** 目标（Skill ID 或 Tool 名称） */
    target: string
    /** 步骤描述 */
    description: string
    /** 状态 */
    status: PlanStepStatus
    /** 执行结果（错误信息） */
    result?: string | { error?: string }
    /** 预估耗时（秒） */
    estimatedDuration?: number
}

export interface ExecutionPlan {
    /** 计划 ID */
    id: string
    /** 目标描述 */
    goal: string
    /** 计划步骤 */
    steps: PlanStep[]
    /** 预计总耗时（秒） */
    estimatedDuration: number
    /** 计划置信度 (0-1) */
    confidence: number
    /** 状态 */
    status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
}

interface PlannerStepsProps {
    /** 执行计划 */
    plan: ExecutionPlan
    /** 自定义类名 */
    className?: string
}

// ============================================
// Helper Components
// ============================================

/**
 * 步骤状态图标
 */
function StepStatusIcon({ status }: { status: PlanStepStatus }) {
    switch (status) {
        case 'pending':
            return <Circle className="w-3.5 h-3.5 text-zinc-400" />
        case 'running':
            return <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin" />
        case 'completed':
            return <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
        case 'failed':
            return <XCircle className="w-3.5 h-3.5 text-red-500" />
        case 'skipped':
            return <SkipForward className="w-3.5 h-3.5 text-zinc-400" />
        default:
            return <Circle className="w-3.5 h-3.5 text-zinc-400" />
    }
}

/**
 * 步骤类型标签
 */
function StepTypeTag({ type }: { type: PlanStep['type'] }) {
    const config = {
        skill: { label: 'Skill', className: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300' },
        tool: { label: 'Tool', className: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
        sub_plan: { label: 'Plan', className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
    }

    const { label, className } = config[type]

    return (
        <span className={cn('px-1.5 py-0.5 text-[10px] font-medium rounded', className)}>
            {label}
        </span>
    )
}


/**
 * 连接线
 */
function StepConnector({ isLast, isActive }: { isLast: boolean; isActive: boolean }) {
    if (isLast) return null

    return (
        <div className="absolute left-[6.75px] top-[18px] w-0.5 h-[calc(100%-8px)]">
            <div
                className={cn(
                    'w-full h-full',
                    isActive ? 'bg-blue-300 dark:bg-blue-600' : 'bg-zinc-200 dark:bg-zinc-700'
                )}
            />
        </div>
    )
}

// ============================================
// Main Component
// ============================================

/**
 * Planner 步骤展示组件
 * 显示 Planner Agent 拆分的执行计划步骤
 */
export function PlannerSteps({ plan, className }: PlannerStepsProps) {
    return (
        <div className={cn('space-y-0 max-w-sm', className)}>
            {/* Steps List */}
            {plan.steps.map((step, index) => {
                const isActive = step.status === 'running'
                const isLast = index === plan.steps.length - 1
                const isPast = step.status === 'completed' || step.status === 'failed' || step.status === 'skipped'

                return (
                    <div key={step.id} className="relative">
                        {/* Connector Line */}
                        <StepConnector isLast={isLast} isActive={isActive} />

                        {/* Step Content - 单行显示，支持换行 */}
                        <div
                            className={cn(
                                'relative flex items-center gap-2 py-1.5 pl-0.5',
                                isActive && 'bg-blue-50/50 dark:bg-blue-900/10 rounded'
                            )}
                        >
                            {/* Status Icon */}
                            <div className="shrink-0">
                                <StepStatusIcon status={step.status} />
                            </div>

                            {/* Step Info - 内联显示，支持换行 */}
                            <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                                {/* Description */}
                                <span className={cn(
                                    'text-xs',
                                    isActive ? 'text-blue-700 dark:text-blue-300 font-medium' :
                                        isPast ? 'text-zinc-500 dark:text-zinc-400' :
                                            'text-zinc-700 dark:text-zinc-200'
                                )}>
                                    {step.description}
                                </span>

                                {/* Type Tag */}
                                <StepTypeTag type={step.type} />

                                {/* Estimated Duration - 显示在右侧 */}
                                {step.estimatedDuration && (
                                    <span className="text-[10px] text-zinc-400 ml-auto shrink-0">
                                        ~{step.estimatedDuration}s
                                    </span>
                                )}
                            </div>

                            {/* Error Message - 仅在失败时显示 */}
                            {step.status === 'failed' && step.result && (
                                <div className="absolute left-6 top-full mt-0.5 px-2 py-1 bg-red-50 dark:bg-red-900/20 rounded text-[10px] text-red-600 dark:text-red-400 w-[calc(100%-1.5rem)]">
                                    {typeof step.result === 'string'
                                        ? step.result
                                        : (step.result.error || '执行失败')}
                                </div>
                            )}
                        </div>
                    </div>
                )
            })}
        </div>
    )
}

export default PlannerSteps
