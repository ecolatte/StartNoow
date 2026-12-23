'use client'

import * as React from 'react'
import { Play, Square, Clock, Plus, Trash2 } from 'lucide-react'
import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import {
  startTimeEntry,
  stopTimeEntry,
  getTaskTimeEntries,
  getTaskTotalTime,
  addTimeEntry,
  deleteTimeEntry,
  type TimeEntryData,
} from '@/app/actions/time-tracking'

interface TimeTrackerProps {
  taskId: string
  className?: string
}

/**
 * 格式化分钟为可读时间
 */
function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}分钟`
  }
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (mins === 0) {
    return `${hours}小时`
  }
  return `${hours}小时${mins}分钟`
}

export function TimeTracker({ taskId, className }: TimeTrackerProps) {
  const [entries, setEntries] = React.useState<TimeEntryData[]>([])
  const [totalTime, setTotalTime] = React.useState(0)
  const [activeEntry, setActiveEntry] = React.useState<TimeEntryData | null>(null)
  const [elapsedTime, setElapsedTime] = React.useState(0)
  const [loading, setLoading] = React.useState(false)
  const [showAddDialog, setShowAddDialog] = React.useState(false)

  // 加载数据
  const loadData = React.useCallback(async () => {
    const [entriesData, total] = await Promise.all([
      getTaskTimeEntries(taskId),
      getTaskTotalTime(taskId),
    ])
    setEntries(entriesData)
    setTotalTime(total)

    // 检查是否有正在进行的计时
    const active = entriesData.find(e => !e.endedAt)
    setActiveEntry(active || null)
  }, [taskId])

  React.useEffect(() => {
    loadData()
  }, [loadData])

  // 计时器
  React.useEffect(() => {
    if (!activeEntry) {
      setElapsedTime(0)
      return
    }

    const updateElapsed = () => {
      const elapsed = Math.floor((Date.now() - new Date(activeEntry.startedAt).getTime()) / 60000)
      setElapsedTime(elapsed)
    }

    updateElapsed()
    const interval = setInterval(updateElapsed, 60000) // 每分钟更新

    return () => clearInterval(interval)
  }, [activeEntry])

  const handleStart = async () => {
    setLoading(true)
    try {
      const result = await startTimeEntry(taskId)
      if (result.success) {
        loadData()
      }
    } finally {
      setLoading(false)
    }
  }

  const handleStop = async () => {
    if (!activeEntry) return
    setLoading(true)
    try {
      const result = await stopTimeEntry(activeEntry.id)
      if (result.success) {
        loadData()
      }
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (entryId: string) => {
    if (!confirm('确定要删除这条时间记录吗？')) return
    await deleteTimeEntry(entryId)
    loadData()
  }

  return (
    <div className={cn('space-y-3', className)}>
      {/* 总时间和控制按钮 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">
            总计: {formatDuration(totalTime + elapsedTime)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {activeEntry ? (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleStop}
              disabled={loading}
            >
              <Square className="h-4 w-4 mr-1" />
              停止 ({formatDuration(elapsedTime)})
            </Button>
          ) : (
            <Button
              variant="default"
              size="sm"
              onClick={handleStart}
              disabled={loading}
            >
              <Play className="h-4 w-4 mr-1" />
              开始计时
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowAddDialog(true)}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* 时间记录列表 */}
      {entries.length > 0 && (
        <div className="space-y-2 max-h-[200px] overflow-y-auto">
          {entries.map(entry => (
            <div
              key={entry.id}
              className={cn(
                'flex items-center justify-between p-2 rounded-md text-sm',
                entry.endedAt ? 'bg-muted/50' : 'bg-primary/10 border border-primary/20'
              )}
            >
              <div className="flex items-center gap-2">
                {entry.user && (
                  <Avatar className="h-5 w-5">
                    <AvatarImage src={entry.user.avatarUrl || undefined} />
                    <AvatarFallback className="text-[10px]">
                      {entry.user.name?.slice(0, 2) || 'U'}
                    </AvatarFallback>
                  </Avatar>
                )}
                <div>
                  <div className="text-xs text-muted-foreground">
                    {format(new Date(entry.startedAt), 'M/d HH:mm', { locale: zhCN })}
                    {entry.endedAt && (
                      <> - {format(new Date(entry.endedAt), 'HH:mm', { locale: zhCN })}</>
                    )}
                  </div>
                  {entry.description && (
                    <div className="text-xs">{entry.description}</div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-medium">
                  {entry.duration ? formatDuration(entry.duration) : '进行中...'}
                </span>
                {entry.endedAt && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => handleDelete(entry.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 手动添加对话框 */}
      <AddTimeEntryDialog
        open={showAddDialog}
        onOpenChange={setShowAddDialog}
        taskId={taskId}
        onSuccess={loadData}
      />
    </div>
  )
}

// 手动添加时间记录对话框
function AddTimeEntryDialog({
  open,
  onOpenChange,
  taskId,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  taskId: string
  onSuccess: () => void
}) {
  const [date, setDate] = React.useState(format(new Date(), 'yyyy-MM-dd'))
  const [startTime, setStartTime] = React.useState('09:00')
  const [endTime, setEndTime] = React.useState('10:00')
  const [description, setDescription] = React.useState('')
  const [loading, setLoading] = React.useState(false)

  const handleSubmit = async () => {
    setLoading(true)
    try {
      const startedAt = new Date(`${date}T${startTime}:00`)
      const endedAt = new Date(`${date}T${endTime}:00`)

      if (endedAt <= startedAt) {
        toast.error('结束时间必须晚于开始时间')
        return
      }

      const result = await addTimeEntry(taskId, {
        startedAt,
        endedAt,
        description: description || undefined,
      })

      if (result.success) {
        onSuccess()
        onOpenChange(false)
        setDescription('')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>添加时间记录</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">日期</label>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">开始时间</label>
              <Input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">结束时间</label>
              <Input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">描述（可选）</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="做了什么..."
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={loading}>
            添加
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
