'use client'

import * as React from 'react'
import { MoreHorizontal, Search, X, Crown, User, Eye, Users, Info, Check, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogTitle,
} from '@/components/ui/dialog'
import * as VisuallyHidden from '@radix-ui/react-visually-hidden'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip'
import { Input } from '@/components/ui/input'
import {
    getProjectMembers,
    addProjectMember,
    removeProjectMember,
    updateMemberRole,
    inviteExternalMember,
    type ProjectMemberData,
} from '@/app/actions/project-member'
import { getWorkspaceMembers } from '@/app/actions/workspace'
import type { ProjectMemberRole } from '@prisma/client'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { getAvatarInitials } from '@/lib/identifier'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

interface ProjectMemberManagerProps {
    projectId: string
    workspaceId: string
    open: boolean
    onOpenChange: (open: boolean) => void
    onActivityChange?: () => void
    onProjectMembersUpdated?: (update: {
        members: { id: string; name: string | null; avatarUrl: string | null; role: ProjectMemberRole }[]
        lead: { id: string; name: string | null; avatarUrl: string | null } | null
        leadId: string | null
    }) => void
}

const ROLE_CONFIG: Record<ProjectMemberRole, { label: string; description?: string }> = {
    OWNER: { label: '负责人', description: '拥有所有权限' },
    MEMBER: { label: '成员', description: '可以编辑内容' },
    EXTERNAL: { label: '外部成员', description: '受限访问' },
    VIEWER: { label: '查看者', description: '仅可查看' },
}

export function ProjectMemberManager({
    projectId,
    workspaceId,
    open,
    onOpenChange,
    onActivityChange,
    onProjectMembersUpdated,
}: ProjectMemberManagerProps) {
    const [members, setMembers] = React.useState<ProjectMemberData[]>([])
    const [workspaceMembers, setWorkspaceMembers] = React.useState<any[]>([])
    const [loading, setLoading] = React.useState(true)
    const [searchQuery, setSearchQuery] = React.useState('')

    // Invite/Add states
    const [adding, setAdding] = React.useState(false)
    const [inviteInput, setInviteInput] = React.useState('')
    const [inviteRole, setInviteRole] = React.useState<'EXTERNAL' | 'VIEWER'>('EXTERNAL')
    const [inviting, setInviting] = React.useState(false)
    const [addPopoverOpen, setAddPopoverOpen] = React.useState(false)

    const [currentUserRole, setCurrentUserRole] = React.useState<ProjectMemberRole | undefined>()
    const [currentUserId, setCurrentUserId] = React.useState<string | undefined>()

    React.useEffect(() => {
        if (open) {
            loadData()
        }
    }, [open, projectId, workspaceId])

    const buildMembersUpdate = (memberData: ProjectMemberData[]) => {
        const summarizedMembers = memberData.map(m => ({
            id: m.user.id,
            name: m.user.name,
            avatarUrl: m.user.avatarUrl,
            role: m.role,
        }))
        const owner = memberData.find(m => m.role === 'OWNER')?.user ?? null
        return {
            members: summarizedMembers,
            lead: owner ? { id: owner.id, name: owner.name, avatarUrl: owner.avatarUrl } : null,
            leadId: owner?.id ?? null,
        }
    }

    const loadData = async (): Promise<ProjectMemberData[] | null> => {
        setLoading(true)
        const [membersResult, wsResult] = await Promise.all([
            getProjectMembers(projectId),
            getWorkspaceMembers(workspaceId),
        ])

        if (membersResult.success) {
            setMembers(membersResult.members)
            setCurrentUserRole(membersResult.currentUserRole)
            setCurrentUserId(membersResult.currentUserId)
        }
        if (wsResult.success && wsResult.members) {
            setWorkspaceMembers(wsResult.members)
        }
        setLoading(false)

        return membersResult.success ? membersResult.members : null
    }

    const handleAddMember = async (userId: string) => {
        setAdding(true)
        const result = await addProjectMember(projectId, userId)
        if (result.success) {
            const updatedMembers = await loadData()
            if (updatedMembers) {
                onProjectMembersUpdated?.(buildMembersUpdate(updatedMembers))
            }
            onActivityChange?.()
            setAddPopoverOpen(false)
        } else {
            toast.error(result.message)
        }
        setAdding(false)
    }

    const handleRemoveMember = async (userId: string) => {
        const isSelf = userId === currentUserId
        const confirmMessage = isSelf ? '确定要退出该项目吗？' : '确定要移除该成员吗？'
        if (!confirm(confirmMessage)) return
        const result = await removeProjectMember(projectId, userId)
        if (result.success) {
            if (isSelf) {
                onOpenChange(false)
            }
            const updatedMembers = await loadData()
            if (updatedMembers) {
                onProjectMembersUpdated?.(buildMembersUpdate(updatedMembers))
            }
            onActivityChange?.()
        } else {
            toast.error(result.message)
        }
    }

    const handleRoleChange = async (userId: string, role: ProjectMemberRole) => {
        if (role === 'OWNER') {
            const member = members.find(m => m.userId === userId)
            const memberName = member?.user.name || member?.user.email || ''
            if (!confirm(`是否转交负责人至 ${memberName}？`)) {
                return
            }
        }

        const result = await updateMemberRole(projectId, userId, role)
        if (result.success) {
            const updatedMembers = await loadData()
            if (updatedMembers) {
                onProjectMembersUpdated?.(buildMembersUpdate(updatedMembers))
            }
            onActivityChange?.()
        } else {
            toast.error(result.message)
        }
    }

    const handleInviteExternal = async () => {
        if (!inviteInput.trim()) {
            toast.error('请输入邮箱或手机号')
            return
        }
        setInviting(true)
        const result = await inviteExternalMember(projectId, inviteInput.trim(), inviteRole)
        if (result.success) {
            setInviteInput('')
            const updatedMembers = await loadData()
            if (updatedMembers) {
                onProjectMembersUpdated?.(buildMembersUpdate(updatedMembers))
            }
            onActivityChange?.()
            setAddPopoverOpen(false)
        } else {
            toast.error(result.message)
        }
        setInviting(false)
    }

    // Filter members
    const filteredMembers = members.filter(m => {
        const query = searchQuery.toLowerCase()
        return (
            m.user.name?.toLowerCase().includes(query) ||
            m.user.email.toLowerCase().includes(query)
        )
    })

    // Search workspace members not in project
    const searchedWorkspaceCandidates = React.useMemo(() => {
        if (!searchQuery.trim()) return []
        const query = searchQuery.toLowerCase()
        return workspaceMembers.filter(wm => {
            const isMember = members.some(m => m.userId === wm.user.id)
            if (isMember) return false
            return (
                wm.user.name?.toLowerCase().includes(query) ||
                wm.user.email.toLowerCase().includes(query)
            )
        })
    }, [searchQuery, workspaceMembers, members])

    // Get available workspace members
    const availableMembers = workspaceMembers.filter(
        wm => !members.some(m => m.userId === wm.user.id)
    )

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                showCloseButton={false}
                className="sm:max-w-[680px] p-0 gap-0 overflow-hidden"
                aria-describedby={undefined}
            >
                <VisuallyHidden.Root>
                    <DialogTitle>项目成员</DialogTitle>
                </VisuallyHidden.Root>

                {/* Header Area - consistent with TaskFormDialog */}
                <div className="flex items-center justify-between px-4 h-12 shrink-0 border-b">
                    <div className="flex items-center gap-2 text-sm font-medium">
                        <span>项目成员</span>
                        <span className="text-muted-foreground font-normal text-xs">· {members.length}人</span>
                    </div>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={() => onOpenChange(false)}
                    >
                        <X className="h-4 w-4" />
                    </Button>
                </div>

                <div className="p-6 pb-2">
                    <div className="flex items-center justify-between gap-4">
                        <div className="relative flex-1 max-w-[240px]">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input
                                className="pl-9 bg-muted/30 border-input/60 h-9"
                                placeholder="搜索成员..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                        </div>

                        {currentUserRole === 'OWNER' && (
                            <Popover open={addPopoverOpen} onOpenChange={setAddPopoverOpen}>
                                <PopoverTrigger asChild>
                                    <Button className="h-9 bg-zinc-900 text-zinc-50 hover:bg-zinc-900/90 shadow-sm font-medium text-xs px-4">
                                        <Plus className="w-3.5 h-3.5 mr-1.5" />
                                        邀请成员
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-[320px] p-0" align="end">
                                    <Tabs defaultValue="workspace" className="w-full">
                                        <TabsList className="w-full justify-start rounded-none border-b bg-transparent p-0">
                                            <TabsTrigger
                                                value="workspace"
                                                className="rounded-none border-b-2 border-transparent px-4 py-2 hover:text-foreground data-[state=active]:border-primary data-[state=active]:shadow-none"
                                            >
                                                团队成员
                                            </TabsTrigger>
                                            <TabsTrigger
                                                value="invite"
                                                className="rounded-none border-b-2 border-transparent px-4 py-2 hover:text-foreground data-[state=active]:border-primary data-[state=active]:shadow-none"
                                            >
                                                邀请外部
                                            </TabsTrigger>
                                        </TabsList>
                                        <div className="p-4">
                                            <TabsContent value="workspace" className="mt-0 space-y-3">
                                                <div className="text-sm font-medium text-muted-foreground mb-2">选择成员加入项目</div>
                                                <ScrollArea className="h-[200px]">
                                                    {availableMembers.length > 0 ? (
                                                        <div className="space-y-1">
                                                            {availableMembers.map(wm => (
                                                                <button
                                                                    key={wm.user.id}
                                                                    onClick={() => handleAddMember(wm.user.id)}
                                                                    disabled={adding}
                                                                    className="w-full flex items-center gap-2 p-2 rounded-md hover:bg-muted text-sm transition-colors text-left"
                                                                >
                                                                    <Avatar className="h-6 w-6">
                                                                        <AvatarImage src={wm.user.avatarUrl} />
                                                                        <AvatarFallback>{getAvatarInitials(wm.user.name, wm.user.email)}</AvatarFallback>
                                                                    </Avatar>
                                                                    <div className="flex-1 truncate">
                                                                        <div className="font-medium truncate">{wm.user.name}</div>
                                                                        <div className="text-xs text-muted-foreground truncate">{wm.user.email}</div>
                                                                    </div>
                                                                    {adding && <span className="text-xs text-muted-foreground">添加中...</span>}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="text-sm text-muted-foreground text-center py-8">
                                                            暂无更多成员可添加
                                                        </div>
                                                    )}
                                                </ScrollArea>
                                            </TabsContent>
                                            <TabsContent value="invite" className="mt-0 space-y-3">
                                                <div className="space-y-2">
                                                    <label className="text-sm font-medium">邮箱或手机号</label>
                                                    <Input
                                                        placeholder="输入对方账号"
                                                        value={inviteInput}
                                                        onChange={(e) => setInviteInput(e.target.value)}
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <label className="text-sm font-medium">角色权限</label>
                                                    <Select
                                                        value={inviteRole}
                                                        onValueChange={(value) => setInviteRole(value as 'EXTERNAL' | 'VIEWER')}
                                                    >
                                                        <SelectTrigger>
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="EXTERNAL">外部成员 (受限)</SelectItem>
                                                            <SelectItem value="VIEWER">查看者 (只读)</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <Button
                                                    className="w-full mt-2"
                                                    onClick={handleInviteExternal}
                                                    disabled={inviting || !inviteInput.trim()}
                                                >
                                                    {inviting ? '发送邀请...' : '发送邀请'}
                                                </Button>
                                            </TabsContent>
                                        </div>
                                    </Tabs>
                                </PopoverContent>
                            </Popover>
                        )}
                    </div>
                </div>

                {/* Header Row */}
                <div className="grid grid-cols-[2fr_2fr_1fr_60px] gap-4 px-6 py-2 border-b bg-muted/20 text-xs font-medium text-muted-foreground">
                    <div>姓名</div>
                    <div>邮箱</div>
                    <div>角色</div>
                    <div className="text-center">操作</div>
                </div>

                {/* Member List */}
                <ScrollArea className="h-[400px]">
                    <div className="px-6 py-2 space-y-1">
                        {loading ? (
                            <div className="py-8 text-center text-muted-foreground text-sm">
                                加载中...
                            </div>
                        ) : (filteredMembers.length === 0 && searchedWorkspaceCandidates.length === 0) ? (
                            <div className="py-12 text-center text-muted-foreground text-sm">
                                没有找到相关成员
                            </div>
                        ) : (
                            <>
                                {/* Existing Project Members */}
                                {filteredMembers.map(member => (
                                    <MemberRow
                                        key={member.id}
                                        member={member}
                                        currentUserRole={currentUserRole}
                                        currentUserId={currentUserId}
                                        onRoleChange={handleRoleChange}
                                        onRemove={handleRemoveMember}
                                    />
                                ))}

                                {/* Workspace Candidates (Search Results) */}
                                {searchedWorkspaceCandidates.map(wm => (
                                    <div
                                        key={wm.user.id}
                                        className="grid grid-cols-[2fr_2fr_1fr_60px] gap-4 items-center py-3 border-b last:border-0 border-border/40 hover:bg-muted/30 -mx-2 px-2 rounded-md transition-colors group"
                                    >
                                        {/* Name */}
                                        <div className="flex items-center gap-3 overflow-hidden">
                                            <Avatar className="h-8 w-8 bg-muted">
                                                <AvatarImage src={wm.user.avatarUrl} />
                                                <AvatarFallback className="text-xs text-muted-foreground">
                                                    {getAvatarInitials(wm.user.name, wm.user.email)}
                                                </AvatarFallback>
                                            </Avatar>
                                            <span className="font-medium text-sm truncate">
                                                {wm.user.name || wm.user.email.split('@')[0]}
                                            </span>
                                        </div>
                                        {/* Email */}
                                        <div className="text-sm text-muted-foreground truncate font-light">
                                            {wm.user.email}
                                        </div>
                                        {/* Role - None */}
                                        <div className="text-xs text-muted-foreground">
                                            -
                                        </div>
                                        {/* Action: Invite */}
                                        <div className="flex justify-end">
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                className="h-7 px-3 text-xs bg-transparent hover:bg-primary hover:text-primary-foreground border-primary/20"
                                                onClick={() => handleAddMember(wm.user.id)}
                                            >
                                                邀请
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </>
                        )}
                    </div>
                </ScrollArea>

                {/* Footer or Padding */}
                <div className="p-2"></div>
            </DialogContent>
        </Dialog>
    )
}

interface MemberRowProps {
    member: ProjectMemberData
    currentUserRole?: ProjectMemberRole
    currentUserId?: string
    onRoleChange: (userId: string, role: ProjectMemberRole) => void
    onRemove: (userId: string) => void
}

function MemberRow({ member, currentUserRole, currentUserId, onRoleChange, onRemove }: MemberRowProps) {
    const [confirmOpen, setConfirmOpen] = React.useState(false)
    const [dropdownOpen, setDropdownOpen] = React.useState(false)

    const isSelf = member.userId === currentUserId
    const canManage = currentUserRole === 'OWNER' && member.role !== 'OWNER'
    const canLeave = isSelf && member.role !== 'OWNER'
    const isWorkspaceExternal = member.workspaceRole === 'EXTERNAL'

    // Calculate editable roles
    const availableRoles = isWorkspaceExternal
        ? (['EXTERNAL', 'VIEWER'] as ProjectMemberRole[])
        : (Object.keys(ROLE_CONFIG) as ProjectMemberRole[])

    const handleRoleSelect = (role: ProjectMemberRole) => {
        if (role === 'OWNER') {
            setConfirmOpen(true)
            setDropdownOpen(false)
        } else {
            onRoleChange(member.userId, role)
            setDropdownOpen(false)
        }
    }

    const handleConfirmTransfer = () => {
        onRoleChange(member.userId, 'OWNER')
        setConfirmOpen(false)
    }

    const memberName = member.user.name || member.user.email

    return (
        <div
            className="grid grid-cols-[2fr_2fr_1fr_60px] gap-4 items-center py-3 border-b last:border-0 border-border/40 hover:bg-muted/30 -mx-2 px-2 rounded-md transition-colors group"
        >
            {/* Name */}
            <div className="flex items-center gap-3 overflow-hidden">
                <Avatar className="h-8 w-8 bg-muted">
                    <AvatarImage src={member.user.avatarUrl || undefined} />
                    <AvatarFallback className="text-xs text-muted-foreground">
                        {getAvatarInitials(member.user.name, member.user.email)}
                    </AvatarFallback>
                </Avatar>
                <span className="font-medium text-sm truncate">
                    {member.user.name || member.user.email.split('@')[0]}
                </span>
            </div>

            {/* Email */}
            <div className="text-sm text-muted-foreground truncate font-light">
                {member.user.email}
            </div>

            {/* Role */}
            <div>
                {currentUserRole === 'OWNER' ? (
                    <Popover open={confirmOpen} onOpenChange={setConfirmOpen}>
                        <PopoverTrigger asChild>
                            <div className="inline-block"> {/* Wrapper to anchor the popover */}
                                <DropdownMenu open={dropdownOpen} onOpenChange={setDropdownOpen}>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="h-7 w-[90px] text-xs bg-transparent hover:bg-muted/50 border-input/60 focus:ring-0 justify-between font-normal"
                                            disabled={member.userId === currentUserId}
                                        >
                                            <span className="truncate">{ROLE_CONFIG[member.role].label}</span>
                                            {/* Using a simple Chevron down character or icon if imported, utilizing existing lucide imports */}
                                            {/* We don't have ChevronDown imported, just use text or leave empty as Button style implies action */}
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        {availableRoles.map(role => (
                                            <DropdownMenuItem
                                                key={role}
                                                onClick={(e) => {
                                                    e.preventDefault() // Prevent auto-closing if we want to handle logic first
                                                    handleRoleSelect(role)
                                                }}
                                                className="text-xs"
                                            >
                                                {ROLE_CONFIG[role].label}
                                            </DropdownMenuItem>
                                        ))}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </PopoverTrigger>
                        <PopoverContent className="w-60 p-3" align="end" side="top">
                            <div className="space-y-3">
                                <p className="text-sm font-medium">是否转交负责人至 {memberName}？</p>
                                <div className="flex items-center justify-end gap-2">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-3 text-xs"
                                        onClick={() => setConfirmOpen(false)}
                                    >
                                        取消
                                    </Button>
                                    <Button
                                        size="sm"
                                        className="h-7 px-3 text-xs"
                                        onClick={handleConfirmTransfer}
                                    >
                                        确认
                                    </Button>
                                </div>
                            </div>
                        </PopoverContent>
                    </Popover>
                ) : (
                    <span className="inline-flex items-center justify-center h-7 px-3 rounded-md text-xs border bg-muted/20 text-muted-foreground cursor-default">
                        {ROLE_CONFIG[member.role].label}
                    </span>
                )}
            </div>

            {/* Action */}
            <div className="flex justify-end">
                {(canManage || canLeave) && (
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-3 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all font-normal"
                        onClick={() => onRemove(member.userId)}
                    >
                        {isSelf ? '退出' : '移除'}
                    </Button>
                )}
            </div>
        </div>
    )
}
