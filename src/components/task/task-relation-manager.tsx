'use client'

import * as React from 'react'
import { Link2, Plus, X, ArrowRight, ArrowLeft, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { STATUS_CONFIG } from './status-selector'
import { formatTaskCode } from '@/lib/identifier'
import {
  getTaskRelations,
  addTaskRelation,
  removeTaskRelation,
} from '@/app/actions/task-relations'
import type { TaskRelationType, TaskStatus } from '@prisma/client'

interface TaskRelationManagerProps {
  taskId: string
  workspaceId: string
  availableTasks: {
    id: string
    number?: number
    title: string
    status: TaskStatus
  }[]
  className?: string
}

interface RelationItem {
  id: string
  relationType: TaskRelationType
  task: {
    id: string
    number?: number
    title: string
    status: string
  }
}

const RELATION_TYPE_LABELS: Record<TaskRelationType, string> = {
  BLOCKS: '阻塞',
  RELATES_TO: '关联',
  DUPLICATES: '重复',
}

export function TaskRelationManager({
  taskId,
  workspaceId,
  availableTasks,
  className,
}: TaskRelationManagerProps) {
  const [blocks, setBlocks] = React.useState<RelationItem[]>([])
  const [blockedBy, setBlockedBy] = React.useState<RelationItem[]>([])
  const [loading, setLoading] = React.useState(true)
  const [addingType, setAddingType] = React.useState<'blocks' | 'blockedBy' | null>(null)
  const [relationType, setRelationType] = React.useState<TaskRelationType>('BLOCKS')

  // 加载关联数据
  const loadRelations = React.useCallback(async () => {
    setLoading(true)
    try {
      const data = await getTaskRelations(taskId)
      setBlocks(data.blocks)
      setBlockedBy(data.blockedBy)
    } finally {
      setLoading(false)
    }
  }, [taskId])

  React.useEffect(() => {
    loadRelations()
  }, [loadRelations])

  // 添加关联
  const handleAddRelation = async (targetTaskId: string) => {
    if (addingType === 'blocks') {
      // 当前任务阻塞目标任务
      await addTaskRelation(taskId, targetTaskId, relationType)
    } else {
      // 目标任务阻塞当前任务
      await addTaskRelation(targetTaskId, taskId, relationType)
    }
    setAddingType(null)
    loadRelations()
  }

  // 移除关联
  const handleRemoveRelation = async (relationId: string) => {
    await removeTaskRelation(relationId)
    loadRelations()
  }

  // 过滤可选任务（排除已关联的和自己）
  const getFilteredTasks = () => {
    const relatedIds = new Set([
      taskId,
      ...blocks.map(r => r.task.id),
      ...blockedBy.map(r => r.task.id),
    ])
    return availableTasks.filter(t => !relatedIds.has(t.id))
  }

  if (loading) {
    return (
      <div className={cn('flex items-center gap-2 text-sm text-muted-foreground', className)}>
        <Loader2 className="h-4 w-4 animate-spin" />
        加载中...
      </div>
    )
  }

  const hasRelations = blocks.length > 0 || blockedBy.length > 0

  return (
    <div className={cn('space-y-3', className)}>
      {/* 标题 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Link2 className="h-4 w-4" />
          任务关联
        </div>

        <Popover open={addingType !== null} onOpenChange={(open) => !open && setAddingType(null)}>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7">
              <Plus className="h-4 w-4 mr-1" />
              添加
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80 p-0" align="end">
            {/* 选择关联方向 */}
            {addingType === null ? (
              <div className="p-2 space-y-1">
                <Button
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => setAddingType('blocks')}
                >
                  <ArrowRight className="h-4 w-4 mr-2" />
                  此任务阻塞...
                </Button>
                <Button
                  variant="ghost"
                  className="w-full justify-start"
                  onClick={() => setAddingType('blockedBy')}
                >
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  此任务被阻塞于...
                </Button>
              </div>
            ) : (
              <>
                {/* 选择关联类型 */}
                <div className="p-2 border-b">
                  <Select
                    value={relationType}
                    onValueChange={(v) => setRelationType(v as TaskRelationType)}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="BLOCKS">阻塞</SelectItem>
                      <SelectItem value="RELATES_TO">关联</SelectItem>
                      <SelectItem value="DUPLICATES">重复</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* 搜索任务 */}
                <Command>
                  <CommandInput placeholder="搜索任务..." />
                  <CommandList>
                    <CommandEmpty>未找到任务</CommandEmpty>
                    <CommandGroup>
                      {getFilteredTasks().map(task => {
                        const statusConfig = STATUS_CONFIG[task.status as TaskStatus]
                        const StatusIcon = statusConfig?.icon
                        return (
                          <CommandItem
                            key={task.id}
                            value={task.title}
                            onSelect={() => handleAddRelation(task.id)}
                            className="flex items-center gap-2"
                          >
                            {StatusIcon && (
                              <StatusIcon
                                className="h-4 w-4 shrink-0"
                                style={{ color: statusConfig.color }}
                              />
                            )}
                            <span className="text-xs text-muted-foreground shrink-0">
                              {formatTaskCode(task.number)}
                            </span>
                            <span className="truncate">{task.title}</span>
                          </CommandItem>
                        )
                      })}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </>
            )}
          </PopoverContent>
        </Popover>
      </div>

      {/* 关联列表 */}
      {!hasRelations ? (
        <div className="text-sm text-muted-foreground py-2">
          暂无关联任务
        </div>
      ) : (
        <div className="space-y-2">
          {/* 此任务阻塞的任务 */}
          {blocks.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <ArrowRight className="h-3 w-3" />
                阻塞
              </div>
              {blocks.map(relation => (
                <RelationBadge
                  key={relation.id}
                  relation={relation}
                  onRemove={() => handleRemoveRelation(relation.id)}
                />
              ))}
            </div>
          )}

          {/* 阻塞此任务的任务 */}
          {blockedBy.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <ArrowLeft className="h-3 w-3" />
                被阻塞于
              </div>
              {blockedBy.map(relation => (
                <RelationBadge
                  key={relation.id}
                  relation={relation}
                  onRemove={() => handleRemoveRelation(relation.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// 关联任务类型标签
function RelationBadge({
  relation,
  onRemove,
}: {
  relation: RelationItem
  onRemove: () => void
}) {
  const statusConfig = STATUS_CONFIG[relation.task.status as TaskStatus]
  const StatusIcon = statusConfig?.icon
  const isDone = relation.task.status === 'DONE'

  return (
    <div className={cn(
      'flex items-center gap-2 p-2 rounded-md text-sm',
      isDone ? 'bg-green-50 dark:bg-green-950/20' : 'bg-muted/50'
    )}>
      {StatusIcon && (
        <StatusIcon
          className="h-4 w-4 shrink-0"
          style={{ color: statusConfig.color }}
        />
      )}
      <span className="text-xs text-muted-foreground shrink-0">
        {formatTaskCode(relation.task.number)}
      </span>
      <span className={cn('flex-1 truncate', isDone && 'line-through text-muted-foreground')}>
        {relation.task.title}
      </span>
      <Badge variant="outline" className="text-[10px] h-5">
        {RELATION_TYPE_LABELS[relation.relationType]}
      </Badge>
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6 shrink-0"
        onClick={onRemove}
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  )
}
