"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  ChevronDown,
  LogOut,
  Plus,
  Settings,
  Sparkles,
  UserPlus,
  Shield,
  ArrowLeftRight,
} from "lucide-react"
import { useSession, signOut } from "next-auth/react"

import { cn } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { getAvatarInitials } from "@/lib/identifier"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import { useUIStore, type TeamInfo } from "@/stores/ui-store"
import { checkIsSuperAdmin } from "@/app/actions/admin"
import { setDefaultWorkspace } from "@/app/actions/workspace"
import { getPlanName } from "@/lib/plans"

interface WorkspaceSwitcherProps {
  className?: string
  collapsed?: boolean
  onShowSettings?: (tab?: string) => void
  onShowUpgrade?: () => void
  onShowCreateTeam?: () => void
  /** Reserved for future "join team" feature */
  onShowJoinTeam?: () => void
}

interface SessionUser {
  name?: string | null
  email?: string | null
  image?: string | null
  plan?: string
}

const AVATAR_COLORS = [
  "bg-red-500", "bg-orange-500", "bg-amber-500",
  "bg-green-500", "bg-emerald-500", "bg-teal-500",
  "bg-cyan-500", "bg-blue-500", "bg-indigo-500",
  "bg-violet-500", "bg-purple-500", "bg-fuchsia-500",
  "bg-pink-500", "bg-rose-500"
]

const WORKSPACE_SCOPED_VIEWS = new Set([
  'projects',
  'docs',
  'clients',
  'enterprise-library',
  'weekly-plan',
  'ai-execution',
])

const RESOURCE_SCOPED_VIEWS = new Set([
  'project',
  'doc',
  'task-detail',
])

const WORKSPACE_RESOURCE_PARAMS = [
  'projectId',
  'cycleId',
  'expandFolder',
  'folderId',
  'folderName',
  'isNew',
]

function getAvatarColor(id: string) {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash)
  }
  const index = Math.abs(hash) % AVATAR_COLORS.length
  return AVATAR_COLORS[index]
}

export function WorkspaceSwitcher({
  className,
  collapsed,
  onShowSettings,
  onShowUpgrade,
  onShowCreateTeam,
}: WorkspaceSwitcherProps) {
  const router = useRouter()
  const { data: session } = useSession()
  const { currentContext, availableTeams, switchContext } = useUIStore()
  const [isSuperAdmin, setIsSuperAdmin] = React.useState(false)

  const user = session?.user

  // 检查是否是超级管理员
  React.useEffect(() => {
    checkIsSuperAdmin().then(setIsSuperAdmin)
  }, [])

  // 获取当前工作空间名称
  const currentWorkspaceName = React.useMemo(() => {
    // 直接返回当前上下文的工作空间名称
    return currentContext.workspaceName || '选择团队'
  }, [currentContext])

  // 判断当前是否为团队上下文
  const isTeamContext = currentContext.type === 'TEAM'

  // 切换到团队空间
  const handleSwitchToTeam = async (team: TeamInfo) => {
    const currentUrl = new URL(window.location.href)
    const view = currentUrl.searchParams.get('view') || 'my-tasks'

    switchContext({
      type: 'TEAM',
      workspaceId: team.id,
      workspaceName: team.name,
      role: team.role,
    })
    // 保存为默认工作空间（服务器端持久化，跨设备）
    void setDefaultWorkspace(team.id).then((result) => {
      if (!result.success) {
        console.error('Failed to persist default workspace:', result.message)
      }
    })

    if (WORKSPACE_SCOPED_VIEWS.has(view)) {
      const params = new URLSearchParams(currentUrl.searchParams.toString())
      params.set('view', view)
      params.set('id', team.id)
      WORKSPACE_RESOURCE_PARAMS.forEach((param) => params.delete(param))
      router.replace(`/dashboard?${params.toString()}`)
      return
    }

    if (RESOURCE_SCOPED_VIEWS.has(view) || currentUrl.searchParams.has('projectId')) {
      router.replace('/dashboard?view=my-tasks')
    }
  }

  // 用户信息
  const typedUser = user as SessionUser | undefined
  const userInitial = getAvatarInitials(typedUser?.name || typedUser?.email)
  const userName = typedUser?.name || '用户'
  const userEmail = typedUser?.email || ''
  const userPlan = typedUser?.plan || 'FREE'
  const planLabel = getPlanName(userPlan, 'cn')

  // 获取当前工作空间的头像
  const currentWorkspaceAvatar = React.useMemo(() => {
    // 尝试从 availableTeams 中找到当前工作空间的头像
    const currentTeam = availableTeams.find(t => t.id === currentContext.workspaceId)
    return currentTeam?.avatar || undefined
  }, [currentContext, availableTeams])

  // 获取当前工作空间的首字母
  const currentWorkspaceInitial = React.useMemo(() => {
    return getAvatarInitials(currentContext.workspaceName, 'W')
  }, [currentContext])

  // 构建所有工作空间列表（只显示用户实际创建/加入的工作空间）
  const allWorkspaces = React.useMemo(() => {
    const list: Array<{
      id: string
      name: string
      type: 'PERSONAL' | 'TEAM'
      role?: string
      avatar?: string
    }> = []

    // 添加用户的工作空间（不再有默认的"我的工作空间"）
    availableTeams.forEach(team => {
      list.push({
        id: team.id,
        name: team.name,
        type: 'TEAM',
        role: team.role === 'OWNER' ? '创建者' : undefined,
        avatar: team.avatar,
      })
    })

    return list
  }, [availableTeams])

  const handleWorkspaceClick = (workspace: typeof allWorkspaces[0]) => {
    const team = availableTeams.find(t => t.id === workspace.id)
    if (team) {
      handleSwitchToTeam(team)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            "flex items-center w-full rounded-lg transition-colors cursor-pointer focus:outline-none",
            collapsed ? "justify-center py-2" : "gap-1.5 px-2 py-2 hover:bg-accent/50",
            className
          )}
        >
          <Avatar className={cn(
            "size-5 shrink-0",
            !collapsed && "-ml-0.5",
            "rounded-[8px]"
          )}>
            <AvatarImage src={currentWorkspaceAvatar} alt={currentWorkspaceName || 'Team'} />
            <AvatarFallback className={cn(
              "text-[10px] text-white",
              getAvatarColor(currentContext.type === 'PERSONAL' ? 'personal' : currentContext.workspaceId || 'default'),
              "rounded-[8px]"
            )}>
              {currentWorkspaceInitial}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <>
              <span className="truncate font-medium text-sm flex-1 text-left">
                {currentWorkspaceName}
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground/50" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-[220px] rounded-lg p-2"
        align="start"
        sideOffset={4}
      >
        {/* Header: User Info */}
        <div className="flex items-center gap-[6px] pl-[6px] pr-2 py-2 bg-sidebar-accent/50 rounded-md mb-1">
          <Avatar className="size-5 rounded-full">
            <AvatarImage src={typedUser?.image || undefined} alt={typedUser?.name || 'User'} />
            <AvatarFallback className="text-[10px] bg-primary/10 text-primary rounded-full">
              {userInitial}
            </AvatarFallback>
          </Avatar>
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-medium truncate text-foreground leading-tight">{userName}</span>
            <span className="text-[11px] truncate text-muted-foreground leading-tight">{userEmail}</span>
          </div>
        </div>

        <DropdownMenuSeparator />

        {/* Group: Actions */}
        <DropdownMenuGroup>
          {/* Invite Members - only show in Team context */}
          {isTeamContext && (
            <DropdownMenuItem
              onClick={() => onShowSettings?.('team_members')}
              className="gap-2 p-2 cursor-pointer"
            >
              <UserPlus className="size-4 text-muted-foreground" />
              <span>邀请成员</span>
            </DropdownMenuItem>
          )}

          {/* Switch Workspace - Submenu */}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="gap-2 p-2 cursor-pointer">
              <ArrowLeftRight className="size-4 text-muted-foreground" />
              <span>切换团队</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-56">
              {/* Workspace List */}
              {allWorkspaces.map((workspace) => (
                <DropdownMenuItem
                  key={workspace.id}
                  onClick={() => handleWorkspaceClick(workspace)}
                  className="gap-2 p-2 cursor-pointer"
                >
                  <Avatar className="size-5 rounded-[8px]">
                    {workspace.avatar ? (
                      <AvatarImage src={workspace.avatar} alt={workspace.name} />
                    ) : null}
                    <AvatarFallback className={cn(
                      "text-[10px] text-white rounded-[8px]",
                      getAvatarColor(workspace.id)
                    )}>
                      {getAvatarInitials(workspace.name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="flex-1 truncate">{workspace.name}</span>
                  {workspace.role && (
                    <span className="text-muted-foreground text-xs">{workspace.role}</span>
                  )}
                </DropdownMenuItem>
              ))}

              <DropdownMenuSeparator />

              {/* Create or Join Team */}
              <DropdownMenuItem
                onClick={() => {
                  // 优先显示创建团队对话框
                  onShowCreateTeam?.()
                }}
                className="gap-2 p-2 cursor-pointer"
              >
                <Plus className="size-4 text-muted-foreground" />
                <span>创建或加入一个团队...</span>
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        {/* Group: System */}
        <DropdownMenuGroup>
          <DropdownMenuItem
            onClick={() => onShowUpgrade?.()}
            className="gap-2 p-2 cursor-pointer"
          >
            <Sparkles className="size-4 text-muted-foreground" />
            <span>升级套餐</span>
            <Badge variant="secondary" className="ml-auto text-[10px] h-5 font-normal text-muted-foreground">
              {planLabel}
            </Badge>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => onShowSettings?.()}
            className="gap-2 p-2 cursor-pointer"
          >
            <Settings className="size-4 text-muted-foreground" />
            <span>设置</span>
            <DropdownMenuShortcut>⌘,</DropdownMenuShortcut>
          </DropdownMenuItem>
          {isSuperAdmin && (
            <DropdownMenuItem
              onClick={() => router.push('/admin')}
              className="gap-2 p-2 cursor-pointer"
            >
              <Shield className="size-4 text-muted-foreground" />
              <span>管理后台</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={async () => {
            await signOut({ redirect: false })
            router.push('/login')
            router.refresh()
          }}
          className="gap-2 p-2 cursor-pointer group focus:bg-destructive/10 focus:text-destructive"
        >
          <LogOut className="size-4 text-muted-foreground group-focus:text-destructive" />
          <span>退出登录</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
