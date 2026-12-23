'use client'

import * as React from 'react'
import { Link2, ArrowRight, ArrowLeft, X, Plus, AlertCircle, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { formatTaskCode } from '@/lib/identifier'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import {
    getTaskRelations,
    addTaskRelation,
    removeTaskRelation,
} from '@/app/actions/task-relations'
import type { TaskRelationType } from '@prisma/client'

interface TaskRelation {
    id: string
    relationType: TaskRelationType
    task: {
        id: string
        number: number
        title: string
        status: string
    }
}

interface TaskDependenciesProps {
    taskId: string
    projectId?: string
    className?: string
}

const RELATION_TYPE_CONFIG: Record<TaskRelationType, { label: string; color: string }> = {
    BLOCKS: { label: '阻塞', color: 'text-red-500' },
    RELATES_TO: { label: '关联', color: 'text-blue-500' },
    DUPLICATES: { label: '重复', color: 'text-yellow-500' },
}

export function TaskDependencies({ taskId, projectId, className }: TaskDependenciesProps) {
    const [blocks, setBlocks] = React.useState<TaskRelation[]>([])
    const [blockedBy, setBlockedBy] = React.useState<TaskRelation[]>([])
    const [loading, setLoading] = React.useState(true)
    const [adding, setAdding] = React.useState<'blocks' | 'blockedBy' | null>(null)
    const [searchTaskId, setSearchTaskId] = React.useState('')
    const [relationType, setRelationType] = React.useState<TaskRelationType>('BLOCKS')

    React.useEffect(() => {
        loadRelations()
    }, [taskId])

    const loadRelations = async () => {
        setLoading(true)
        const result = await getTaskRelations(taskId)
        setBlocks(result.blocks)
        setBlockedBy(result.blockedBy)
        setLoading(false)
    }

    const handleAddRelation = async (direction: 'blocks' | 'blockedBy') => {
        if (!searchTaskId.trim()) return

        const blockingTaskId = direction === 'blocks' ? taskId : searchTaskId.trim()
        const blockedTaskId = direction === 'blocks' ? searchTaskId.trim() : taskId

        const result = await addTaskRelation(blockingTaskId, blockedTaskId, relationType)
        if (result.success) {
            setSearchTaskId('')
            setAdding(null)
            await loadRelations()
        } else {
            toast.error(result.message)
        }
    }

    const handleRemoveRelation = async (relationId: string) => {
        const result = await removeTaskRelation(relationId)
        if (result.success) {
            await loadRelations()
        } else {
            toast.error(result.message)
        }
    }

    if (loading) {
        return (
            <div className={cn('p-4', className)}>
                <div className="animate-pulse space-y-2">
                    <div className="h-4 bg-muted rounded w-1/3" />
                    <div className="h-8 bg-muted rounded" />
                </div>
            </div>
        )
    }

    const hasRelations = blocks.length > 0 || blockedBy.length > 0

    return (
        <div className={cn('space-y-4', className)}>
            <h3 className="font-medium flex items-center gap-2">
                <Link2 className="h-4 w-4" />
                任务依赖
            </h3>

            {/* 被阻塞（依赖其他任务） */}
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <ArrowLeft className="h-3 w-3" />
                        被阻塞（需要先完成）
                    </span>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2"
                        onClick={() => setAdding('blockedBy')}
                    >
                        <Plus className="h-3 w-3" />
                    </Button>
                </div>

                {adding === 'blockedBy' && (
                    <div className="flex gap-2 p-2 border rounded bg-muted/30">
                        <Input
                            placeholder="输入任务编号（如 t123 或 123）"
                            value={searchTaskId}
                            onChange={(e) => setSearchTaskId(e.target.value)}
                            className="h-8"
                        />
                        <Select value={relationType} onValueChange={(v) => setRelationType(v as TaskRelationType)}>
                            <SelectTrigger className="w-24 h-8">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.keys(RELATION_TYPE_CONFIG) as TaskRelationType[]).map(type => (
                                    <SelectItem key={type} value={type}>
                                        {RELATION_TYPE_CONFIG[type].label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Button size="sm" className="h-8" onClick={() => handleAddRelation('blockedBy')}>
                            添加
                        </Button>
                        <Button size="sm" variant="ghost" className="h-8" onClick={() => setAdding(null)}>
                            取消
                        </Button>
                    </div>
                )}

                {blockedBy.length === 0 ? (
                    <p className="text-xs text-muted-foreground pl-4">无</p>
                ) : (
                    <div className="space-y-1">
                        {blockedBy.map(rel => (
                            <div
                                key={rel.id}
                                className="flex items-center gap-2 p-2 rounded border bg-background group"
                            >
                                {rel.task.status === 'DONE' ? (
                                    <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                                ) : (
                                    <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
                                )}
                                <span className="text-xs text-muted-foreground">
                                    {formatTaskCode(rel.task.number)}
                                </span>
                                <span className={cn('text-sm flex-1 truncate', rel.task.status === 'DONE' && 'line-through text-muted-foreground')}>
                                    {rel.task.title}
                                </span>
                                <span className={cn('text-xs', RELATION_TYPE_CONFIG[rel.relationType].color)}>
                                    {RELATION_TYPE_CONFIG[rel.relationType].label}
                                </span>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 opacity-0 group-hover:opacity-100"
                                    onClick={() => handleRemoveRelation(rel.id)}
                                >
                                    <X className="h-3 w-3" />
                                </Button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* 阻塞其他任务 */}
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <ArrowRight className="h-3 w-3" />
                        阻塞（完成后解锁）
                    </span>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2"
                        onClick={() => setAdding('blocks')}
                    >
                        <Plus className="h-3 w-3" />
                    </Button>
                </div>

                {adding === 'blocks' && (
                    <div className="flex gap-2 p-2 border rounded bg-muted/30">
                        <Input
                            placeholder="输入任务编号（如 t123 或 123）"
                            value={searchTaskId}
                            onChange={(e) => setSearchTaskId(e.target.value)}
                            className="h-8"
                        />
                        <Select value={relationType} onValueChange={(v) => setRelationType(v as TaskRelationType)}>
                            <SelectTrigger className="w-24 h-8">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {(Object.keys(RELATION_TYPE_CONFIG) as TaskRelationType[]).map(type => (
                                    <SelectItem key={type} value={type}>
                                        {RELATION_TYPE_CONFIG[type].label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <Button size="sm" className="h-8" onClick={() => handleAddRelation('blocks')}>
                            添加
                        </Button>
                        <Button size="sm" variant="ghost" className="h-8" onClick={() => setAdding(null)}>
                            取消
                        </Button>
                    </div>
                )}

                {blocks.length === 0 ? (
                    <p className="text-xs text-muted-foreground pl-4">无</p>
                ) : (
                    <div className="space-y-1">
                        {blocks.map(rel => (
                            <div
                                key={rel.id}
                                className="flex items-center gap-2 p-2 rounded border bg-background group"
                            >
                                <span className="text-xs text-muted-foreground">
                                    {formatTaskCode(rel.task.number)}
                                </span>
                                <span className={cn('text-sm flex-1 truncate', rel.task.status === 'DONE' && 'line-through text-muted-foreground')}>
                                    {rel.task.title}
                                </span>
                                <span className={cn('text-xs', RELATION_TYPE_CONFIG[rel.relationType].color)}>
                                    {RELATION_TYPE_CONFIG[rel.relationType].label}
                                </span>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 opacity-0 group-hover:opacity-100"
                                    onClick={() => handleRemoveRelation(rel.id)}
                                >
                                    <X className="h-3 w-3" />
                                </Button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {!hasRelations && !adding && (
                <p className="text-center text-sm text-muted-foreground py-2">
                    暂无依赖关系
                </p>
            )}
        </div>
    )
}
