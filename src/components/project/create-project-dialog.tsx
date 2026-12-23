'use client'

import * as React from 'react'
import {
  Loader2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
} from '@/components/ui/dialog'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { createProject } from '@/app/actions/project'
import { getWorkspaceMembers } from '@/app/actions/workspace'
import { getLabels } from '@/app/actions/label'
import { ProjectPropertiesBar, type Member } from './project-properties-bar'
import type { ProjectStatus } from '@prisma/client'
import type { LabelData } from '@/lib/constants/label-constants'

// 常用 emoji 图标（按分类组织）
const PROJECT_ICONS = [
  // 通用/文件夹
  '📁', '📂', '🗂️', '📋', '📝', '📄',
  // 业务/商务
  '💼', '🏢', '🏗️', '🏭', '🏪', '🏬',
  // 目标/成就
  '🎯', '🏆', '🥇', '⭐', '🌟', '✨',
  // 技术/开发
  '💻', '🖥️', '📱', '⚙️', '🔧', '🛠️',
  // 创意/设计
  '🎨', '✏️', '🖌️', '💡', '🎬', '📸',
  // 数据/分析
  '📊', '📈', '📉', '🔍', '📐', '🧮',
  // 通信/网络
  '🌐', '📡', '💬', '📧', '📞', '🔗',
  // 安全/法律
  '🔒', '🔐', '🛡️', '⚖️', '📜', '🔑',
  // 时间/计划
  '📅', '⏰', '⏳', '🗓️', '📆', '🕐',
  // 交通/物流
  '🚀', '✈️', '🚢', '🚚', '📦', '🎁',
  // 金融/财务
  '💰', '💵', '💳', '🏦', '📊', '💹',
  // 健康/医疗
  '🏥', '💊', '🩺', '❤️', '🧬', '🔬',
  // 教育/学习
  '📚', '🎓', '✏️', '📖', '🧠', '💭',
  // 娱乐/活动
  '🎉', '🎊', '🎈', '🎮', '🎵', '🎤',
  // 自然/环境
  '🌱', '🌿', '🌳', '🌍', '♻️', '🌊',
  // 食品/餐饮
  '🍽️', '☕', '🍕', '🍔', '🥗', '🧁',
]

interface CreateProjectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  onSuccess?: (projectId: string) => void
}

interface WorkspaceMemberRecord {
  user: {
    id: string
    name: string | null
    email: string
    avatarUrl: string | null
  }
}

export function CreateProjectDialog({
  open,
  onOpenChange,
  workspaceId,
  onSuccess,
}: CreateProjectDialogProps) {
  const [loading, setLoading] = React.useState(false)
  const [name, setName] = React.useState('')
  const [icon, setIcon] = React.useState<string>('📁')
  const [status, setStatus] = React.useState<ProjectStatus>('PLANNED')
  const [memberIds, setMemberIds] = React.useState<string[]>([])
  const [startDate, setStartDate] = React.useState<Date | undefined>()
  const [endDate, setEndDate] = React.useState<Date | undefined>()
  const [labelIds, setLabelIds] = React.useState<string[]>([])
  const [showIconPicker, setShowIconPicker] = React.useState(false)
  const isComposing = React.useRef(false)


  // 数据加载
  const [members, setMembers] = React.useState<Member[]>([])
  const [labels, setLabels] = React.useState<LabelData[]>([])



  // 加载成员和标签
  React.useEffect(() => {
    if (open && workspaceId) {
      getWorkspaceMembers(workspaceId).then(res => {
        if (res.success && res.members) {
          const workspaceMembers = res.members as WorkspaceMemberRecord[]
          setMembers(workspaceMembers.map((m) => ({
            id: m.user.id,
            name: m.user.name,
            email: m.user.email,
            avatarUrl: m.user.avatarUrl,
          })))
        }
      })
      getLabels(workspaceId).then(labels => {
        setLabels(labels)
      })
    }
  }, [open, workspaceId])

  const handleSubmit = async () => {
    if (!name.trim()) return

    setLoading(true)
    try {
      const result = await createProject({
        name: name.trim(),
        icon,
        status,
        memberIds: memberIds.length > 0 ? memberIds : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        labelIds: labelIds.length > 0 ? labelIds : undefined,

        workspaceId,
      })

      if (result.success && result.project) {
        window.dispatchEvent(new CustomEvent('explorer-refresh'))
        window.dispatchEvent(new CustomEvent('project-created'))
        onOpenChange(false)
        resetForm()
        if (onSuccess) {
          onSuccess(result.project.id)
        }
      } else {
        toast.error(result.message || '新建失败')
      }
    } catch (error) {
      console.error('Create project error:', error)
      toast.error('新建项目失败')
    } finally {
      setLoading(false)
    }
  }

  const resetForm = () => {
    setName('')
    setIcon('📁')
    setStatus('PLANNED')
    setMemberIds([])
    setStartDate(undefined)
    setEndDate(undefined)
    setLabelIds([])

  }

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      resetForm()
    }
    onOpenChange(open)
  }



  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-[680px] p-0 gap-0 max-h-[90vh] overflow-hidden flex flex-col"
        aria-describedby={undefined}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault()
            if (name.trim() && !loading) {
              handleSubmit()
            }
          }
        }}
      >
        {/* 头部 */}
        <div className="flex items-center gap-2 px-4 py-3 border-b text-sm text-muted-foreground">
          <span className="font-medium">新建项目</span>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="px-6 py-4 space-y-4">
            {/* 图标选择器 */}
            <Popover open={showIconPicker} onOpenChange={setShowIconPicker}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="w-10 h-10 rounded-lg border flex items-center justify-center hover:bg-accent transition-colors text-xl"
                >
                  {icon}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-2" align="start">
                <div
                  className="overflow-y-auto overscroll-contain"
                  style={{ maxHeight: '240px' }}
                  onWheel={(e) => e.stopPropagation()}
                >
                  <div className="grid grid-cols-8 gap-1">
                    {PROJECT_ICONS.map((emoji, index) => (
                      <button
                        key={`${emoji}-${index}`}
                        type="button"
                        onClick={() => {
                          setIcon(emoji)
                          setShowIconPicker(false)
                        }}
                        className={cn(
                          "w-8 h-8 rounded hover:bg-accent flex items-center justify-center text-lg shrink-0",
                          icon === emoji && "bg-accent"
                        )}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            {/* 项目名称 */}
            <Input
              autoFocus
              placeholder="项目名称"
              value={name}
              onCompositionStart={() => {
                isComposing.current = true
              }}
              onCompositionEnd={(e) => {
                isComposing.current = false
                //Composition end triggers a final update with the committed value
                const value = e.currentTarget.value
                const filtered = value.replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s\-|_:：]/g, '')
                setName(filtered)
              }}
              onChange={(e) => {
                const value = e.target.value
                if (isComposing.current) {
                  // In composition, update state directly to show IME input
                  setName(value)
                  return
                }
                const filtered = value.replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s\-|_:：]/g, '')
                setName(filtered)
              }}
              maxLength={30}
              className="border-0 text-2xl font-medium px-0 h-auto focus-visible:ring-0 placeholder:text-muted-foreground/50 shadow-none bg-transparent dark:bg-transparent"
            />
            {name.length > 0 && (
              <span className="text-xs text-muted-foreground">{name.length}/30</span>
            )}

            {/* 选项栏 */}
            <ProjectPropertiesBar
              status={status}
              onStatusChange={setStatus}
              showLead={false}  // 创建时不显示负责人选择，创建者自动成为负责人
              memberIds={memberIds}
              onMemberIdsChange={setMemberIds}
              members={members}
              labelIds={labelIds}
              onLabelIdsChange={setLabelIds}
              labels={labels}
              workspaceId={workspaceId}
              onLabelsChange={() => {
                getLabels(workspaceId).then(labels => {
                  setLabels(labels)
                })
              }}
              startDate={startDate}
              onStartDateChange={setStartDate}
              endDate={endDate}
              onEndDateChange={setEndDate}
              className="py-2"
            />


          </div>
        </div>

        {/* 底部按钮 */}
        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t bg-muted/30">
          <Button
            variant="ghost"
            onClick={() => handleOpenChange(false)}
            disabled={loading}
          >
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || loading}>
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            新建项目
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
