'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createWorkspace, setDefaultWorkspace } from '@/app/actions/workspace'
import { useUIStore } from '@/stores/ui-store'
import { Loader2 } from 'lucide-react'

interface CreateTeamDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
}

export function CreateTeamDialog({ open, onOpenChange }: CreateTeamDialogProps) {
    const router = useRouter()
    const [teamName, setTeamName] = React.useState('')
    const [isLoading, setIsLoading] = React.useState(false)
    const [error, setError] = React.useState('')
    const { setAvailableTeams, availableTeams, switchContext } = useUIStore()

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!teamName.trim()) {
            setError('请输入团队名称')
            return
        }

        setIsLoading(true)
        setError('')

        try {
            const result = await createWorkspace({ name: teamName.trim() })
            if (result.success && result.workspace) {
                // 更新团队列表
                setAvailableTeams([...availableTeams, result.workspace])
                // 切换到新创建的团队
                switchContext({
                    type: 'TEAM',
                    workspaceId: result.workspace.id,
                    workspaceName: result.workspace.name,
                    role: 'OWNER',
                })
                // 保存为默认工作空间
                setDefaultWorkspace(result.workspace.id)
                setTeamName('')
                onOpenChange(false)
                // 跳转到默认视图，刷新内容区
                router.push('/dashboard?view=my-tasks')
            } else {
                setError(result.message || '创建失败')
            }
        } catch (err) {
            setError('创建失败，请稍后重试')
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>新建团队</DialogTitle>
                    <DialogDescription>
                        创建一个新的团队空间，邀请成员一起协作
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit}>
                    <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                            <Label htmlFor="team-name">团队名称</Label>
                            <Input
                                id="team-name"
                                placeholder="输入团队名称"
                                value={teamName}
                                onChange={(e) => setTeamName(e.target.value)}
                                disabled={isLoading}
                            />
                            {error && (
                                <p className="text-sm text-destructive">{error}</p>
                            )}
                        </div>
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={isLoading}
                        >
                            取消
                        </Button>
                        <Button type="submit" disabled={isLoading}>
                            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            创建
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
