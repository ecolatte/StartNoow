'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { Settings, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { updateProject, deleteProject, getProjectDeleteImpact } from '@/app/actions/project'

interface ProjectSettingsMenuProps {
    project: {
        id: string
        name: string
        description: string | null
        status: string
    }
    onUpdate?: () => void
}

export function ProjectSettingsMenu({ project, onUpdate }: ProjectSettingsMenuProps) {
    const router = useRouter()
    const [showEditDialog, setShowEditDialog] = React.useState(false)
    const [showDeleteDialog, setShowDeleteDialog] = React.useState(false)
    const [loading, setLoading] = React.useState(false)

    // 编辑表单状态
    const [name, setName] = React.useState(project.name)
    const [description, setDescription] = React.useState(project.description || '')
    const [status, setStatus] = React.useState(project.status)
    const [deleteImpact, setDeleteImpact] = React.useState<{ tasks: number; documents: number } | null>(null)

    // 重置表单
    React.useEffect(() => {
        setName(project.name)
        setDescription(project.description || '')
        setStatus(project.status)
    }, [project])

    // 当打开删除对话框时，获取影响分析
    React.useEffect(() => {
        if (showDeleteDialog) {
            setDeleteImpact(null)
            getProjectDeleteImpact(project.id).then(result => {
                if (result.success && result.counts) {
                    setDeleteImpact({
                        tasks: result.counts.tasks,
                        documents: result.counts.documents,
                    })
                }
            })
        }
    }, [showDeleteDialog, project.id])

    // 保存编辑
    const handleSave = async () => {
        setLoading(true)
        try {
            const result = await updateProject(project.id, {
                name,
                description,
                status,
            })
            if (result.success) {
                setShowEditDialog(false)
                onUpdate?.()
                // 通知侧边栏刷新星标项目（项目名称可能变更）
                window.dispatchEvent(new Event('starred-projects-changed'))
            }
        } catch (error) {
            console.error('Failed to update project:', error)
        } finally {
            setLoading(false)
        }
    }

    const [confirmName, setConfirmName] = React.useState('')

    // 删除项目
    const handleDelete = async () => {
        setLoading(true)
        try {
            const result = await deleteProject(project.id)
            if (result.success) {
                setShowDeleteDialog(false)
                router.push('/dashboard?view=projects')
            }
        } catch (error) {
            console.error('Failed to delete project:', error)
        } finally {
            setLoading(false)
        }
    }

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm">
                        <Settings className="h-4 w-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onClick={() => setShowEditDialog(true)}>
                        <Pencil className="h-4 w-4 mr-2" />
                        编辑项目信息
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        onClick={() => setShowDeleteDialog(true)}
                        className="text-red-600 focus:text-red-600"
                    >
                        <Trash2 className="h-4 w-4 mr-2" />
                        删除项目
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>

            {/* 编辑对话框 */}
            <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>编辑项目信息</DialogTitle>
                        <DialogDescription>
                            修改项目的基本信息
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="name">项目名称</Label>
                            <Input
                                id="name"
                                value={name}
                                onChange={(e) => {
                                    // 只允许中文、英文、数字和空格
                                    const filtered = e.target.value.replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s]/g, '')
                                    setName(filtered)
                                }}
                                maxLength={30}
                                placeholder="输入项目名称"
                            />
                            <span className="text-xs text-muted-foreground">{name.length}/30</span>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="description">项目描述</Label>
                            <Textarea
                                id="description"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="输入项目描述（可选）"
                                rows={3}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="status">项目状态</Label>
                            <Select value={status} onValueChange={setStatus}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ACTIVE">进行中</SelectItem>
                                    <SelectItem value="COMPLETED">已完成</SelectItem>
                                    <SelectItem value="ARCHIVED">已归档</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setShowEditDialog(false)}>
                            取消
                        </Button>
                        <Button onClick={handleSave} disabled={loading || !name.trim()}>
                            {loading ? '保存中...' : '保存'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 删除确认对话框 */}
            <Dialog
                open={showDeleteDialog}
                onOpenChange={(open) => {
                    setShowDeleteDialog(open)
                    if (!open) setConfirmName('')
                }}
            >
                <DialogContent aria-describedby={undefined}>
                    <DialogHeader>
                        <DialogTitle>确认删除项目？</DialogTitle>
                        <div className="text-sm text-muted-foreground mt-2 space-y-2">
                            <p>此操作将永久删除项目「{project.name}」，包含以下内容：</p>

                            {deleteImpact ? (
                                <div className="bg-muted/50 p-3 rounded-md border border-border/50 text-xs flex items-center gap-6">
                                    <span className="text-foreground font-medium">• {deleteImpact.tasks} 个任务</span>
                                    <span className="text-foreground font-medium">• {deleteImpact.documents} 个文档</span>
                                </div>
                            ) : (
                                <div className="text-xs text-muted-foreground italic">正在计算关联数据...</div>
                            )}

                        </div>
                    </DialogHeader>

                    <div className="space-y-2 py-2">
                        <Label>
                            请输入项目名称以确认删除，<span className="text-destructive">此操作无法撤销。</span>
                        </Label>
                        <Input
                            value={confirmName}
                            onChange={(e) => setConfirmName(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && confirmName === project.name) {
                                    handleDelete()
                                }
                            }}
                            placeholder={project.name}
                            className="bg-muted/50"
                        />
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setShowDeleteDialog(false)
                                setConfirmName('')
                            }}
                        >
                            取消
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={handleDelete}
                            disabled={loading || confirmName !== project.name}
                        >
                            {loading ? '删除中...' : '确认删除'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
