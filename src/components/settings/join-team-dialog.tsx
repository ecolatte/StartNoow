'use client'

import * as React from 'react'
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
import { joinTeamByInviteCode } from '@/app/actions/workspace'
import { useUIStore } from '@/stores/ui-store'
import { Loader2 } from 'lucide-react'

interface JoinTeamDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
}

export function JoinTeamDialog({ open, onOpenChange }: JoinTeamDialogProps) {
    const [inviteCode, setInviteCode] = React.useState('')
    const [isLoading, setIsLoading] = React.useState(false)
    const [error, setError] = React.useState('')
    const { setAvailableTeams, availableTeams, switchContext } = useUIStore()

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!inviteCode.trim()) {
            setError('请输入邀请码')
            return
        }

        setIsLoading(true)
        setError('')

        try {
            const result = await joinTeamByInviteCode(inviteCode.trim())
            if (result.success && result.workspace) {
                // 更新团队列表
                setAvailableTeams([...availableTeams, result.workspace])
                // 切换到加入的团队
                switchContext({
                    type: 'TEAM',
                    workspaceId: result.workspace.id,
                    workspaceName: result.workspace.name,
                    role: result.workspace.role,
                })
                setInviteCode('')
                onOpenChange(false)
            } else {
                setError(result.message || '加入失败')
            }
        } catch (err) {
            setError('加入失败，请稍后重试')
        } finally {
            setIsLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>加入团队</DialogTitle>
                    <DialogDescription>
                        输入团队邀请码加入一个已有的团队
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit}>
                    <div className="grid gap-4 py-4">
                        <div className="grid gap-2">
                            <Label htmlFor="invite-code">邀请码</Label>
                            <Input
                                id="invite-code"
                                placeholder="输入团队邀请码"
                                value={inviteCode}
                                onChange={(e) => setInviteCode(e.target.value)}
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
                            加入
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
