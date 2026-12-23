'use client'

import * as React from 'react'
import { X, Trash2, CheckCircle, AlertCircle, User, Tag, Calendar } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { STATUS_CONFIG } from './status-selector'
import { PRIORITY_CONFIG } from './priority-selector'
import type { TaskStatus, TaskPriority } from '@prisma/client'
import type { Member } from './assignee-selector'
import {
  batchUpdateTaskStatus,
  batchUpdateTaskPriority,
  batchUpdateTaskAssignee,
  batchDeleteTasks,
} from '@/app/actions/task-batch'

interface BatchActionBarProps {
  selectedIds: string[]
  onClear: () => void
  onComplete: () => void
  members?: Member[]
}

export function BatchActionBar({
  selectedIds,
  onClear,
  onComplete,
  members = [],
}: BatchActionBarProps) {
  const [loading, setLoading] = React.useState(false)

  if (selectedIds.length === 0) return null

  const handleAction = async (action: () => Promise<any>) => {
    setLoading(true)
    try {
      await action()
      onComplete()
      onClear()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-4">
      <div className="flex items-center gap-2 px-4 py-2 bg-background border rounded-lg shadow-lg">
        <span className="text-sm font-medium mr-2">
          已选择 {selectedIds.length} 项
        </span>

        {/* 状态 */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" disabled={loading}>
              <CheckCircle className="h-4 w-4 mr-1" />
              状态
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-40 p-1" align="start">
            {Object.entries(STATUS_CONFIG).map(([status, config]) => {
              if (status === 'ARCHIVED') return null
              const Icon = config.icon
              return (
                <Button
                  key={status}
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => handleAction(() =>
                    batchUpdateTaskStatus(selectedIds, status as TaskStatus)
                  )}
                >
                  <Icon className="h-4 w-4 mr-2" style={{ color: config.color }} />
                  {config.label}
                </Button>
              )
            })}
          </PopoverContent>
        </Popover>

        {/* 优先级 */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" disabled={loading}>
              <AlertCircle className="h-4 w-4 mr-1" />
              优先级
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-40 p-1" align="start">
            {Object.entries(PRIORITY_CONFIG).map(([priority, config]) => {
              const Icon = config.icon
              return (
                <Button
                  key={priority}
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => handleAction(() =>
                    batchUpdateTaskPriority(selectedIds, priority as TaskPriority)
                  )}
                >
                  <Icon className="h-4 w-4 mr-2" style={{ color: config.color }} />
                  {config.label}
                </Button>
              )
            })}
          </PopoverContent>
        </Popover>

        {/* 指派人 */}
        {members.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" disabled={loading}>
                <User className="h-4 w-4 mr-1" />
                指派
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-48 p-1" align="start">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start text-muted-foreground"
                onClick={() => handleAction(() =>
                  batchUpdateTaskAssignee(selectedIds, null)
                )}
              >
                取消指派
              </Button>
              {members.map(member => (
                <Button
                  key={member.id}
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => handleAction(() =>
                    batchUpdateTaskAssignee(selectedIds, member.id)
                  )}
                >
                  {member.name || member.email}
                </Button>
              ))}
            </PopoverContent>
          </Popover>
        )}

        <div className="w-px h-6 bg-border mx-1" />

        {/* 删除 */}
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          disabled={loading}
          onClick={() => {
            if (confirm(`确定要删除 ${selectedIds.length} 个任务吗？`)) {
              handleAction(() => batchDeleteTasks(selectedIds))
            }
          }}
        >
          <Trash2 className="h-4 w-4 mr-1" />
          删除
        </Button>

        {/* 关闭 */}
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClear}>
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
