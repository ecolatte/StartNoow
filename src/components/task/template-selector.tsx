'use client'

import * as React from 'react'
import { FileText, Plus, Check, Settings, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { PrioritySelector } from './priority-selector'
import { StatusSelector } from './status-selector'
import {
  getTaskTemplates,
  createTaskTemplate,
  updateTaskTemplate,
  deleteTaskTemplate,
  applyTaskTemplate,
  type TaskTemplateData,
} from '@/app/actions/task-template'
import type { TaskStatus, TaskPriority } from '@prisma/client'

interface TemplateSelectorProps {
  workspaceId: string
  onApply: (data: {
    title: string
    description: string
    status: TaskStatus
    priority: TaskPriority
  }) => void
  className?: string
}

export function TemplateSelector({
  workspaceId,
  onApply,
  className,
}: TemplateSelectorProps) {
  const [open, setOpen] = React.useState(false)
  const [templates, setTemplates] = React.useState<TaskTemplateData[]>([])
  const [loading, setLoading] = React.useState(false)
  const [showEditor, setShowEditor] = React.useState(false)
  const [editingTemplate, setEditingTemplate] = React.useState<TaskTemplateData | null>(null)

  // 加载模板
  const loadTemplates = React.useCallback(async () => {
    setLoading(true)
    try {
      const data = await getTaskTemplates(workspaceId)
      setTemplates(data)
    } finally {
      setLoading(false)
    }
  }, [workspaceId])

  React.useEffect(() => {
    if (open) {
      loadTemplates()
    }
  }, [open, loadTemplates])

  // 应用模板
  const handleApply = async (templateId: string) => {
    const result = await applyTaskTemplate(templateId)
    if (result.success && result.data) {
      onApply(result.data)
      setOpen(false)
    }
  }

  // 删除模板
  const handleDelete = async (templateId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm('确定要删除这个模板吗？')) return
    await deleteTaskTemplate(templateId)
    loadTemplates()
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className={cn('gap-1.5', className)}>
            <FileText className="h-4 w-4" />
            模板
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-64 p-0" align="start">
          <div className="p-2 border-b">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">任务模板</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7"
                onClick={() => {
                  setEditingTemplate(null)
                  setShowEditor(true)
                }}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="max-h-[300px] overflow-y-auto">
            {loading ? (
              <div className="p-4 text-center text-sm text-muted-foreground">
                加载中...
              </div>
            ) : templates.length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">
                暂无模板
              </div>
            ) : (
              <div className="p-1">
                {templates.map(template => (
                  <div
                    key={template.id}
                    className="flex items-center gap-2 p-2 rounded-md hover:bg-muted cursor-pointer group"
                    onClick={() => handleApply(template.id)}
                  >
                    <span className="text-lg">{template.icon || '📋'}</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">
                        {template.name}
                        {template.isDefault && (
                          <span className="ml-1 text-xs text-muted-foreground">(默认)</span>
                        )}
                      </div>
                      {template.description && (
                        <div className="text-xs text-muted-foreground truncate">
                          {template.description}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditingTemplate(template)
                          setShowEditor(true)
                        }}
                      >
                        <Settings className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-destructive"
                        onClick={(e) => handleDelete(template.id, e)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* 模板编辑器 */}
      <TemplateEditorDialog
        open={showEditor}
        onOpenChange={setShowEditor}
        workspaceId={workspaceId}
        template={editingTemplate}
        onSuccess={() => {
          loadTemplates()
          setShowEditor(false)
        }}
      />
    </>
  )
}

// 模板编辑器对话框
function TemplateEditorDialog({
  open,
  onOpenChange,
  workspaceId,
  template,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  template: TaskTemplateData | null
  onSuccess: () => void
}) {
  const [name, setName] = React.useState('')
  const [description, setDescription] = React.useState('')
  const [icon, setIcon] = React.useState('')
  const [titleTemplate, setTitleTemplate] = React.useState('')
  const [bodyTemplate, setBodyTemplate] = React.useState('')
  const [defaultStatus, setDefaultStatus] = React.useState<TaskStatus>('TODO')
  const [defaultPriority, setDefaultPriority] = React.useState<TaskPriority>('NONE')
  const [isDefault, setIsDefault] = React.useState(false)
  const [loading, setLoading] = React.useState(false)

  // 初始化表单
  React.useEffect(() => {
    if (open) {
      if (template) {
        setName(template.name)
        setDescription(template.description || '')
        setIcon(template.icon || '')
        setTitleTemplate(template.titleTemplate || '')
        setBodyTemplate(template.bodyTemplate || '')
        setDefaultStatus(template.defaultStatus)
        setDefaultPriority(template.defaultPriority)
        setIsDefault(template.isDefault)
      } else {
        setName('')
        setDescription('')
        setIcon('')
        setTitleTemplate('')
        setBodyTemplate('')
        setDefaultStatus('TODO')
        setDefaultPriority('NONE')
        setIsDefault(false)
      }
    }
  }, [open, template])

  const handleSubmit = async () => {
    if (!name.trim()) return

    setLoading(true)
    try {
      const data = {
        name: name.trim(),
        description: description.trim() || undefined,
        icon: icon.trim() || undefined,
        titleTemplate: titleTemplate.trim() || undefined,
        bodyTemplate: bodyTemplate.trim() || undefined,
        defaultStatus,
        defaultPriority,
        isDefault,
      }

      if (template) {
        await updateTaskTemplate(template.id, data)
      } else {
        await createTaskTemplate(workspaceId, data)
      }

      onSuccess()
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{template ? '编辑模板' : '新建模板'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="grid grid-cols-[60px_1fr] gap-4">
            <div className="space-y-2">
              <Label>图标</Label>
              <Input
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                placeholder="📋"
                className="text-center text-lg"
              />
            </div>
            <div className="space-y-2">
              <Label>模板名称 *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如：Bug 报告"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>描述</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="模板用途说明"
            />
          </div>

          <div className="space-y-2">
            <Label>标题前缀</Label>
            <Input
              value={titleTemplate}
              onChange={(e) => setTitleTemplate(e.target.value)}
              placeholder="如：[Bug] "
            />
          </div>

          <div className="space-y-2">
            <Label>描述模板</Label>
            <Textarea
              value={bodyTemplate}
              onChange={(e) => setBodyTemplate(e.target.value)}
              placeholder="## 问题描述&#10;&#10;## 复现步骤&#10;&#10;## 预期行为"
              rows={5}
            />
          </div>

          <div className="flex items-center gap-4">
            <div className="space-y-2">
              <Label>默认状态</Label>
              <StatusSelector value={defaultStatus} onChange={setDefaultStatus} />
            </div>
            <div className="space-y-2">
              <Label>默认优先级</Label>
              <PrioritySelector value={defaultPriority} onChange={setDefaultPriority} />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <Label>设为默认模板</Label>
            <Switch checked={isDefault} onCheckedChange={setIsDefault} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || loading}>
            {template ? '保存' : '创建'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
