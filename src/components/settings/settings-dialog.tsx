'use client'

import { isSettingsTabAvailable } from '@/lib/optional-features'
import * as React from 'react'
import { useSearchParams } from "next/navigation"
import { toast } from 'sonner'
import {
    Dialog,
    DialogContent,
    DialogTitle,
    DialogDescription,
    DialogHeader,
    DialogFooter,
} from "@/components/ui/dialog"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
    Settings,
    Check,
    Loader2,
    Info,
    HelpCircle,
    RefreshCw,
    AlertCircle,
    Sparkles,
    Crown,
    Shield,
    User as UserIcon,
    Trash2,
    Users,
    Building2,
    ShoppingBag,
    Laptop,
    Compass,
    Mail,
    UserPlus,
    Clock,
    X,
    Bot,
    Cable,
    PackageOpen,
    Upload,
    FileText,
    Image as ImageIcon,
    ShieldCheck,
    FileWarning,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { DateTimeRangePicker } from "@/components/ui/date-time-range-picker"
import type { DateTimeRangeValue } from "@/components/ui/date-time-range-picker-utils"
import { useSession } from "next-auth/react"
import { changePassword } from '@/app/actions/auth'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { getCycleSettings, updateCycleSettings, type CycleSettings } from '@/app/actions/cycle-settings'
import { getWorkspaceDetails, updateWorkspace, deleteWorkspace } from '@/app/actions/workspace'
import {
    submitWorkspaceEnterpriseVerificationObjection,
    verifyWorkspaceEnterprise,
} from '@/app/actions/enterprise-verification'
import {
    clearWorkspaceCalendarDayType,
    getWorkspaceCalendarDays,
    setWorkspaceCalendarDayType,
    type WorkspaceCalendarDayItem,
} from '@/app/actions/rhythm'
import { useUIStore } from '@/stores/ui-store'
import { AiEditor } from '@/components/editor/ai-editor'
import { GLOBAL_ICONS } from '@/lib/icons'
import { getWorkspaceSettings, updateMemberRole, type WorkspaceMemberInfo, type PendingInvitationInfo } from '@/app/actions/settings'
import { removeMember } from '@/app/actions/team'
import { createInvitation } from '@/app/actions/invitation'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import {
    GeneralTab,
    AccountTab,
    HelpTab,
    AboutTab,
    AISettingsTab,
    NavigationTab,
    NotificationSettingsTab,
    normalizeSettingsTab,
    type CanonicalSettingsTab,
    type SettingsTab,
} from './tabs'
import { getNavigationSettings, type NavigationPermissions } from '@/app/actions/navigation-settings'
import { useRealtimeEvent } from '@/hooks/use-realtime'
import { RealtimeEventType, type WorkspaceInvitationPayload } from '@/lib/realtime/types'
import { getAvatarInitials } from '@/lib/identifier'
import { getPlanName } from '@/lib/plans'
import { UNLOCK_LEVEL_INFO } from '@/types/cycle-settings-types'

const AVATAR_COLORS = [
    "bg-red-500", "bg-orange-500", "bg-amber-500",
    "bg-green-500", "bg-emerald-500", "bg-teal-500",
    "bg-cyan-500", "bg-blue-500", "bg-indigo-500",
    "bg-violet-500", "bg-purple-500", "bg-fuchsia-500",
    "bg-pink-500", "bg-rose-500"
]

const AI_MEMBERS_CREATE_EVENT = 'startnoow-ai-members-create'
const AI_MEMBERS_OPEN_EXECUTION_EVENT = 'startnoow-ai-members-open-execution'
const AI_SKILLS_IMPORT_EVENT = 'startnoow-ai-skills-import'
type EnterpriseVerificationStatus = 'UNVERIFIED' | 'VERIFIED' | 'DISPUTED'

function getAvatarColor(id: string) {
    let hash = 0
    for (let i = 0; i < id.length; i++) {
        hash = id.charCodeAt(i) + ((hash << 5) - hash)
    }
    const index = Math.abs(hash) % AVATAR_COLORS.length
    return AVATAR_COLORS[index]
}

function isSamePendingInvitationTarget(left: PendingInvitationInfo, right: PendingInvitationInfo): boolean {
    const leftEmail = left.email?.trim().toLowerCase()
    const rightEmail = right.email?.trim().toLowerCase()

    if (leftEmail && rightEmail) {
        return leftEmail === rightEmail
    }

    if (left.phone && right.phone) {
        return left.phone === right.phone
    }

    return false
}

function isHumanWorkspaceMember(member: WorkspaceMemberInfo): member is Extract<WorkspaceMemberInfo, { memberType: 'human' }> {
    return member.memberType === 'human'
}

function isAiWorkspaceMember(member: WorkspaceMemberInfo): member is Extract<WorkspaceMemberInfo, { memberType: 'ai' }> {
    return member.memberType === 'ai'
}

function getEnterpriseVerificationBadge(status: EnterpriseVerificationStatus) {
    if (status === 'VERIFIED') {
        return {
            label: '已认证',
            className: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
        }
    }

    if (status === 'DISPUTED') {
        return {
            label: '异议处理中',
            className: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
        }
    }

    return {
        label: '未认证',
        className: 'border-border bg-muted/50 text-muted-foreground',
    }
}

const WORKSPACE_CALENDAR_DAY_OPTIONS = [
    { value: 'HOLIDAY', label: '节假日' },
    { value: 'OPTIONAL_REST', label: '主动休息日' },
    { value: 'OPTIONAL_WORKDAY', label: '调班工作日' },
] as const

type WorkspaceCalendarDayOptionValue = typeof WORKSPACE_CALENDAR_DAY_OPTIONS[number]['value']

function formatDateInputValue(date: Date, timeZone?: string) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: timeZone || 'UTC',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date)
}

function formatLocalDateInputValue(date: Date) {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

function parseDateInputValue(dateValue: string) {
    return new Date(`${dateValue}T12:00:00`)
}

function addDays(date: Date, days: number) {
    const nextDate = new Date(date)
    nextDate.setDate(nextDate.getDate() + days)
    return nextDate
}

function getDateRange(startValue: string, endValue: string) {
    const startDate = parseDateInputValue(startValue)
    const endDate = parseDateInputValue(endValue)
    return startDate <= endDate
        ? { startDate, endDate }
        : { startDate: endDate, endDate: startDate }
}

function eachDateInRange(startValue: string, endValue: string) {
    const { startDate, endDate } = getDateRange(startValue, endValue)
    const dates: Date[] = []
    for (let cursor = startDate; cursor <= endDate; cursor = addDays(cursor, 1)) {
        dates.push(new Date(cursor))
    }
    return dates
}

function getWorkspaceCalendarDateRangeValue(startValue: string, endValue: string): DateTimeRangeValue {
    return {
        start: startValue ? parseDateInputValue(startValue) : null,
        end: endValue ? parseDateInputValue(endValue) : null,
    }
}

function getWorkspaceCalendarDayTypeLabel(dayType: WorkspaceCalendarDayItem['dayType']) {
    switch (dayType) {
        case 'HOLIDAY':
            return '节假日'
        case 'OPTIONAL_REST':
            return '主动休息日'
        case 'OPTIONAL_WORKDAY':
            return '调班工作日'
        case 'WEEKEND':
            return '周末'
        default:
            return '工作日'
    }
}

function getWorkspaceCalendarDayTypeTone(dayType: WorkspaceCalendarDayItem['dayType']) {
    switch (dayType) {
        case 'HOLIDAY':
            return 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
        case 'OPTIONAL_REST':
            return 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300'
        case 'OPTIONAL_WORKDAY':
            return 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300'
        case 'WEEKEND':
            return 'border-slate-500/20 bg-slate-500/10 text-slate-700 dark:text-slate-300'
        default:
            return 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
    }
}

function formatWorkspaceCalendarDisplayDate(date: Date, timeZone: string) {
    return new Intl.DateTimeFormat('zh-CN', {
        timeZone,
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    }).format(date)
}

interface SettingsDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    defaultTab?: SettingsTab
    presentation?: 'dialog' | 'page'
}

export function SettingsDialog({ open, onOpenChange, defaultTab = 'account', presentation = 'dialog' }: SettingsDialogProps) {
    const [activeTab, setActiveTab] = React.useState<CanonicalSettingsTab>(normalizeSettingsTab(defaultTab) ?? 'account')
    const searchParams = useSearchParams()
    const isPagePresentation = presentation === 'page'

    // 监听 URL 中的 tab 参数并切换
    React.useEffect(() => {
        if (open) {
            const normalizedTab = normalizeSettingsTab(searchParams?.get('tab')) ?? normalizeSettingsTab(defaultTab)
            setActiveTab(normalizedTab ?? 'account')
        }
    }, [open, searchParams, defaultTab])

    // 监听外部设置 tab 的事件（用于从解锁卡片跳转）
    React.useEffect(() => {
        const handleSetTab = (event: CustomEvent<{ tab: string }>) => {
            const normalizedTab = normalizeSettingsTab(event.detail.tab)
            if (normalizedTab) {
                setActiveTab(normalizedTab)
            }
        }
        window.addEventListener('settings-set-tab', handleSetTab as EventListener)
        return () => {
            window.removeEventListener('settings-set-tab', handleSetTab as EventListener)
        }
    }, [])

    const { data: session } = useSession()

    // Password State
    const [showPasswordDialog, setShowPasswordDialog] = React.useState(false)
    const [currentPassword, setCurrentPassword] = React.useState('')
    const [newPassword, setNewPassword] = React.useState('')
    const [confirmPassword, setConfirmPassword] = React.useState('')
    const [isSavingPassword, setIsSavingPassword] = React.useState(false)
    const [passwordMessage, setPasswordMessage] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // Delete Account State
    const [showDeleteAlert, setShowDeleteAlert] = React.useState(false)
    const [deleteConfirmName, setDeleteConfirmName] = React.useState('')

    // Weekly Plan Settings State
    const [cycleSettings, setCycleSettings] = React.useState<CycleSettings | null>(null)
    const [cycleSettingsLoading, setCycleSettingsLoading] = React.useState(false)
    const [cycleSettingsError, setCycleSettingsError] = React.useState<string | null>(null)
    const [cycleSettingsSaving, setCycleSettingsSaving] = React.useState(false)
    const [cycleSettingsMessage, setCycleSettingsMessage] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // Workspace Settings State
    const currentContext = useUIStore((state) => state.currentContext)
    const setAvailableTeams = useUIStore((state) => state.setAvailableTeams)
    const availableTeams = useUIStore((state) => state.availableTeams)
    const updateCurrentWorkspaceName = useUIStore((state) => state.updateCurrentWorkspaceName)
    const [workspaceData, setWorkspaceData] = React.useState<{
        id: string
        name: string
        displayName: string | null
        taxId: string | null
        enterpriseVerificationStatus: EnterpriseVerificationStatus
        enterpriseVerifiedAt: Date | null
        logo: string | null
        description: string | null
        slug: string
        timezone: string
    } | null>(null)
    const [workspaceLoading, setWorkspaceLoading] = React.useState(false)
    const [workspaceError, setWorkspaceError] = React.useState<string | null>(null)
    const [workspaceSaving, setWorkspaceSaving] = React.useState(false)
    const [isUploadingLogo, setIsUploadingLogo] = React.useState(false)
    const [workspaceMessage, setWorkspaceMessage] = React.useState<{ type: 'success' | 'error'; text: string } | null>(null)
    const [originalWorkspaceName, setOriginalWorkspaceName] = React.useState('')
    const workspaceLogoInputRef = React.useRef<HTMLInputElement>(null)
    const [workspaceUserRole, setWorkspaceUserRole] = React.useState<'OWNER' | 'ADMIN' | 'MEMBER' | 'EXTERNAL' | null>(null)
    const [workspaceCalendarDays, setWorkspaceCalendarDays] = React.useState<WorkspaceCalendarDayItem[]>([])
    const [workspaceCalendarLoading, setWorkspaceCalendarLoading] = React.useState(false)
    const [workspaceCalendarSaving, setWorkspaceCalendarSaving] = React.useState(false)
    const [workspaceCalendarError, setWorkspaceCalendarError] = React.useState<string | null>(null)
    const [workspaceCalendarStartDate, setWorkspaceCalendarStartDate] = React.useState(() => formatDateInputValue(new Date()))
    const [workspaceCalendarEndDate, setWorkspaceCalendarEndDate] = React.useState(() => formatDateInputValue(new Date()))
    const [workspaceCalendarDayType, setWorkspaceCalendarDayTypeState] = React.useState<WorkspaceCalendarDayOptionValue>('HOLIDAY')
    const [workspaceCalendarDetail, setWorkspaceCalendarDetail] = React.useState('')
    const [enterpriseVerificationDialogOpen, setEnterpriseVerificationDialogOpen] = React.useState(false)
    const [enterpriseVerificationFile, setEnterpriseVerificationFile] = React.useState<File | null>(null)
    const [enterpriseVerificationSaving, setEnterpriseVerificationSaving] = React.useState(false)
    const [enterpriseVerificationError, setEnterpriseVerificationError] = React.useState<string | null>(null)
    const [enterpriseObjectionDialogOpen, setEnterpriseObjectionDialogOpen] = React.useState(false)
    const [enterpriseObjectionReason, setEnterpriseObjectionReason] = React.useState('')
    const [enterpriseObjectionSaving, setEnterpriseObjectionSaving] = React.useState(false)
    const [enterpriseObjectionError, setEnterpriseObjectionError] = React.useState<string | null>(null)

    // Handle Logo Upload
    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file || !currentContext.workspaceId || !workspaceData) return

        if (file.size > 2 * 1024 * 1024) {
            toast.error('图片大小不能超过 2MB')
            return
        }

        setIsUploadingLogo(true)
        const formData = new FormData()
        formData.append('file', file)
        formData.append('workspaceId', currentContext.workspaceId)

        try {
            const response = await fetch('/api/upload/team-logo', {
                method: 'POST',
                body: formData,
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.message || '上传失败')
            }

            // Update local state
            setWorkspaceData(prev => prev ? { ...prev, logo: data.url } : null)

            // Update available teams list in store
            setAvailableTeams(availableTeams.map(t =>
                t.id === currentContext.workspaceId ? { ...t, avatar: data.url } : t
            ))

            toast.success('团队Logo已更新')

        } catch (error) {
            console.error('Upload logo error:', error)
            toast.error(error instanceof Error ? error.message : '上传失败')
        } finally {
            setIsUploadingLogo(false)
            if (workspaceLogoInputRef.current) {
                workspaceLogoInputRef.current.value = ''
            }
        }
    }

    // Delete Workspace State
    const [deleteWorkspaceDialogOpen, setDeleteWorkspaceDialogOpen] = React.useState(false)
    const [deleteWorkspaceConfirmName, setDeleteWorkspaceConfirmName] = React.useState('')
    const [deleteWorkspaceLoading, setDeleteWorkspaceLoading] = React.useState(false)
    const [deleteWorkspaceError, setDeleteWorkspaceError] = React.useState<string | null>(null)

    // Handle delete workspace
    const handleDeleteWorkspace = async () => {
        if (!workspaceData || !currentContext.workspaceId) return
        if (deleteWorkspaceConfirmName !== workspaceData.name) {
            setDeleteWorkspaceError('团队名称不匹配')
            return
        }

        setDeleteWorkspaceLoading(true)
        setDeleteWorkspaceError(null)

        try {
            const result = await deleteWorkspace(currentContext.workspaceId)
            if (result.success) {
                // 从可用团队列表中移除
                setAvailableTeams(availableTeams.filter(t => t.id !== currentContext.workspaceId))
                // 关闭对话框
                setDeleteWorkspaceDialogOpen(false)
                setDeleteWorkspaceConfirmName('')
                // 关闭设置对话框
                onOpenChange(false)
                // 刷新页面以切换到其他工作空间
                window.location.reload()
            } else {
                setDeleteWorkspaceError(result.message || '删除失败')
            }
        } catch (error) {
            setDeleteWorkspaceError('删除失败，请重试')
        } finally {
            setDeleteWorkspaceLoading(false)
        }
    }

    // Team Members State
    const [teamMembers, setTeamMembers] = React.useState<WorkspaceMemberInfo[]>([])
    const [pendingInvitations, setPendingInvitations] = React.useState<PendingInvitationInfo[]>([])
    const [currentUserRole, setCurrentUserRole] = React.useState<'OWNER' | 'ADMIN' | 'MEMBER' | 'EXTERNAL' | null>(null)
    const [teamMembersLoading, setTeamMembersLoading] = React.useState(false)
    const [teamMembersError, setTeamMembersError] = React.useState<string | null>(null)
    const [updatingRoleId, setUpdatingRoleId] = React.useState<string | null>(null)
    const [removingMemberId, setRemovingMemberId] = React.useState<string | null>(null)

    // Invite Member State
    const [showInviteDialog, setShowInviteDialog] = React.useState(false)
    const [inviteEmail, setInviteEmail] = React.useState('')
    const [inviteRole, setInviteRole] = React.useState<'MEMBER' | 'ADMIN'>('MEMBER')
    const [isInviting, setIsInviting] = React.useState(false)
    const [inviteError, setInviteError] = React.useState<string | null>(null)

    // Navigation Permissions State
    const [navPermissions, setNavPermissions] = React.useState<NavigationPermissions>({
        canViewNavigation: true,
        canViewAiConsole: true,
        canViewClients: true,
        canViewEnterpriseLibrary: true,
        canViewWeeklyPlan: true,
        canViewStarredProjects: true,
    })

    // Load Navigation Permissions when dialog opens
    React.useEffect(() => {
        if (open && currentContext.workspaceId) {
            getNavigationSettings(currentContext.workspaceId)
                .then(result => {
                    setNavPermissions(result.permissions)
                })
                .catch(err => {
                    console.error('Failed to load navigation permissions:', err)
                })
        }
    }, [open, currentContext.workspaceId])

    // 切换工作空间时，清理设置弹窗中与工作空间绑定的缓存状态
    React.useEffect(() => {
        setWorkspaceData(null)
        setWorkspaceError(null)
        setWorkspaceMessage(null)
        setOriginalWorkspaceName('')
        setWorkspaceUserRole(null)
        setWorkspaceCalendarDays([])
        setWorkspaceCalendarError(null)
        setWorkspaceCalendarStartDate(formatDateInputValue(new Date()))
        setWorkspaceCalendarEndDate(formatDateInputValue(new Date()))
        setWorkspaceCalendarDayTypeState('HOLIDAY')
        setEnterpriseVerificationDialogOpen(false)
        setEnterpriseVerificationFile(null)
        setEnterpriseVerificationError(null)
        setEnterpriseObjectionDialogOpen(false)
        setEnterpriseObjectionReason('')
        setEnterpriseObjectionError(null)

        setTeamMembers([])
        setPendingInvitations([])
        setCurrentUserRole(null)
        setTeamMembersError(null)
    }, [currentContext.workspaceId])


    // Load Cycle Settings when tab is active
    React.useEffect(() => {
        if (open && activeTab === 'weekly_plan' && !cycleSettings) {
            setCycleSettingsLoading(true)
            setCycleSettingsError(null)
            getCycleSettings()
                .then(settings => {
                    if (!settings) throw new Error('返回数据为空')
                    setCycleSettings(settings)
                })
                .catch(err => {
                    console.error('Failed to load cycle settings:', err)
                    setCycleSettingsError(err instanceof Error ? err.message : '未知错误')
                })
                .finally(() => {
                    setCycleSettingsLoading(false)
                })
        }
    }, [open, activeTab, cycleSettings])

    // Load Workspace Settings when tab is active
    React.useEffect(() => {
        if (!open || activeTab !== 'workspace' || !currentContext.workspaceId) {
            return
        }

        let cancelled = false
        const workspaceId = currentContext.workspaceId

        setWorkspaceLoading(true)
        setWorkspaceError(null)

        getWorkspaceDetails(workspaceId)
            .then(result => {
                if (cancelled) return
                if (!result.success || !result.workspace) {
                    throw new Error(result.message || '获取团队详情失败')
                }
                setWorkspaceData(result.workspace)
                setOriginalWorkspaceName(result.workspace.name)
                setWorkspaceUserRole(result.currentUserRole ?? null)
            })
            .catch(err => {
                if (cancelled) return
                console.error('Failed to load workspace details:', err)
                setWorkspaceError(err instanceof Error ? err.message : '未知错误')
            })
            .finally(() => {
                if (cancelled) return
                setWorkspaceLoading(false)
            })

        return () => {
            cancelled = true
        }
    }, [open, activeTab, currentContext.workspaceId])

    const loadWorkspaceCalendarDays = React.useCallback(async () => {
        if (!currentContext.workspaceId || !workspaceCalendarStartDate || !workspaceCalendarEndDate) return

        setWorkspaceCalendarLoading(true)
        setWorkspaceCalendarError(null)
        try {
            const { startDate, endDate } = getDateRange(workspaceCalendarStartDate, workspaceCalendarEndDate)
            const records = await getWorkspaceCalendarDays(currentContext.workspaceId, startDate, endDate)
            setWorkspaceCalendarDays(records)
        } catch (err) {
            console.error('Failed to load workspace calendar days:', err)
            setWorkspaceCalendarError(err instanceof Error ? err.message : '加载团队日历失败')
        } finally {
            setWorkspaceCalendarLoading(false)
        }
    }, [currentContext.workspaceId, workspaceCalendarStartDate, workspaceCalendarEndDate])

    React.useEffect(() => {
        if (!open || activeTab !== 'workspace' || !currentContext.workspaceId || !workspaceData) {
            return
        }

        void loadWorkspaceCalendarDays()
    }, [open, activeTab, currentContext.workspaceId, workspaceData?.timezone, loadWorkspaceCalendarDays])

    // Load Team Members when tab is active
    React.useEffect(() => {
        if (!open || activeTab !== 'team_members' || !currentContext.workspaceId) {
            return
        }

        let cancelled = false
        const workspaceId = currentContext.workspaceId

        setTeamMembersLoading(true)
        setTeamMembersError(null)

        getWorkspaceSettings(workspaceId)
            .then(result => {
                if (cancelled) return
                if (!result.success || !result.data) {
                    throw new Error(result.message || '获取团队成员失败')
                }
                setTeamMembers(result.data.members)
                setPendingInvitations(result.data.pendingInvitations || [])
                setCurrentUserRole(result.data.currentUserRole)
            })
            .catch(err => {
                if (cancelled) return
                console.error('Failed to load team members:', err)
                setTeamMembersError(err instanceof Error ? err.message : '未知错误')
            })
            .finally(() => {
                if (cancelled) return
                setTeamMembersLoading(false)
            })

        return () => {
            cancelled = true
        }
    }, [open, activeTab, currentContext.workspaceId])

    // 刷新成员列表的函数
    const refreshTeamMembers = React.useCallback(async () => {
        if (!currentContext.workspaceId) return
        try {
            const result = await getWorkspaceSettings(currentContext.workspaceId)
            if (result.success && result.data) {
                setTeamMembers(result.data.members)
                setPendingInvitations(result.data.pendingInvitations || [])
                setCurrentUserRole(result.data.currentUserRole)
            }
        } catch (err) {
            console.error('Failed to refresh team members:', err)
        }
    }, [currentContext.workspaceId])

    // 监听邀请被接受事件，自动刷新成员列表
    useRealtimeEvent(
        RealtimeEventType.WORKSPACE_INVITATION_ACCEPTED,
        (event) => {
            const payload = event.payload as WorkspaceInvitationPayload
            // 只有当事件属于当前工作空间时才刷新
            if (payload.workspaceId === currentContext.workspaceId) {
                refreshTeamMembers()
            }
        }
    )

    // Save Workspace Settings helper
    const handleSaveWorkspaceSetting = async (updates: { name?: string; displayName?: string | null; description?: string; logo?: string | null; timezone?: string }) => {
        if (!workspaceData || !currentContext.workspaceId || workspaceSaving) return
        setWorkspaceSaving(true)
        setWorkspaceMessage(null)
        try {
            const result = await updateWorkspace(currentContext.workspaceId, updates)
            if (result.success) {
                setWorkspaceData(prev => prev ? { ...prev, ...updates } : prev)
                // Use toast for better visibility
                toast.success('团队设置已保存')
                setWorkspaceMessage({ type: 'success', text: '已保存' })
                setTimeout(() => setWorkspaceMessage(null), 2000)
                // 更新 availableTeams 中的名称
                if (updates.name) {
                    setOriginalWorkspaceName(updates.name)
                    setAvailableTeams(availableTeams.map(t =>
                        t.id === currentContext.workspaceId ? { ...t, name: updates.name! } : t
                    ))
                    // 同时更新当前上下文中的工作空间名称，使 sidebar 立即刷新
                    updateCurrentWorkspaceName(updates.name)
                }
            } else {
                const msg = result.message || '保存失败'
                toast.error(msg)
                setWorkspaceMessage({ type: 'error', text: msg })
            }
        } catch (err) {
            toast.error('保存失败')
            setWorkspaceMessage({ type: 'error', text: '保存失败' })
        } finally {
            setWorkspaceSaving(false)
        }
    }

    const handleSaveWorkspaceCalendarDay = async () => {
        if (!currentContext.workspaceId || !workspaceCalendarStartDate || !workspaceCalendarEndDate || workspaceCalendarSaving) return

        setWorkspaceCalendarSaving(true)
        setWorkspaceCalendarError(null)
        try {
            const dates = eachDateInRange(workspaceCalendarStartDate, workspaceCalendarEndDate)
            const detail = workspaceCalendarDetail.trim()
            for (const date of dates) {
                const result = await setWorkspaceCalendarDayType({
                    workspaceId: currentContext.workspaceId,
                    date,
                    dayType: workspaceCalendarDayType,
                    note: detail || null,
                })

                if (!result.success) {
                    throw new Error(result.message || '保存团队日历失败')
                }
            }

            toast.success('团队日历已更新')
            await loadWorkspaceCalendarDays()
        } catch (err) {
            const message = err instanceof Error ? err.message : '保存团队日历失败'
            toast.error(message)
            setWorkspaceCalendarError(message)
        } finally {
            setWorkspaceCalendarSaving(false)
        }
    }

    const handleClearWorkspaceCalendarDay = async (dateValue: string) => {
        if (!currentContext.workspaceId || workspaceCalendarSaving) return

        setWorkspaceCalendarSaving(true)
        setWorkspaceCalendarError(null)
        try {
            const result = await clearWorkspaceCalendarDayType(
                currentContext.workspaceId,
                new Date(`${dateValue}T12:00:00`),
            )

            if (!result.success) {
                throw new Error(result.message || '清除团队日历失败')
            }

            toast.success('团队日历覆盖已清除')
            await loadWorkspaceCalendarDays()
        } catch (err) {
            const message = err instanceof Error ? err.message : '清除团队日历失败'
            toast.error(message)
            setWorkspaceCalendarError(message)
        } finally {
            setWorkspaceCalendarSaving(false)
        }
    }

    const handleVerifyWorkspaceEnterprise = async () => {
        if (!currentContext.workspaceId || !enterpriseVerificationFile || enterpriseVerificationSaving) return

        setEnterpriseVerificationSaving(true)
        setEnterpriseVerificationError(null)
        try {
            const formData = new FormData()
            formData.append('license', enterpriseVerificationFile)
            const result = await verifyWorkspaceEnterprise(currentContext.workspaceId, formData)

            if (!result.success || !result.workspace) {
                const msg = result.message || '企业认证失败'
                setEnterpriseVerificationError(msg)
                toast.error(msg)
                return
            }

            setWorkspaceData(prev => prev ? {
                ...prev,
                displayName: result.workspace!.displayName,
                taxId: result.workspace!.taxId,
                enterpriseVerificationStatus: result.workspace!.enterpriseVerificationStatus,
                enterpriseVerifiedAt: result.workspace!.enterpriseVerifiedAt,
            } : prev)
            setEnterpriseVerificationDialogOpen(false)
            setEnterpriseVerificationFile(null)
            toast.success(result.message || '企业认证已完成')
        } catch {
            const msg = '企业认证失败，请稍后重试'
            setEnterpriseVerificationError(msg)
            toast.error(msg)
        } finally {
            setEnterpriseVerificationSaving(false)
        }
    }

    const handleSubmitEnterpriseObjection = async () => {
        if (!currentContext.workspaceId || enterpriseObjectionSaving) return

        setEnterpriseObjectionSaving(true)
        setEnterpriseObjectionError(null)
        try {
            const result = await submitWorkspaceEnterpriseVerificationObjection(
                currentContext.workspaceId,
                enterpriseObjectionReason
            )

            if (!result.success || !result.workspace) {
                const msg = result.message || '提交异议失败'
                setEnterpriseObjectionError(msg)
                toast.error(msg)
                return
            }

            setWorkspaceData(prev => prev ? {
                ...prev,
                displayName: result.workspace!.displayName,
                taxId: result.workspace!.taxId,
                enterpriseVerificationStatus: result.workspace!.enterpriseVerificationStatus,
                enterpriseVerifiedAt: result.workspace!.enterpriseVerifiedAt,
            } : prev)
            setEnterpriseObjectionDialogOpen(false)
            setEnterpriseObjectionReason('')
            toast.success(result.message || '认证异议已提交')
        } catch (err) {
            const msg = err instanceof Error ? err.message : '提交异议失败'
            setEnterpriseObjectionError(msg)
            toast.error(msg)
        } finally {
            setEnterpriseObjectionSaving(false)
        }
    }

    const totalIrsLevels = React.useMemo(() => Object.keys(UNLOCK_LEVEL_INFO).length, [])

    // Save Cycle Settings helper
    const handleSaveCycleSetting = async (updates: Partial<Omit<CycleSettings, 'unlockStatus'>>) => {
        if (!cycleSettings) return
        setCycleSettingsSaving(true)
        setCycleSettingsMessage(null)
        try {
            const result = await updateCycleSettings(updates)
            if (result.success) {
                setCycleSettings(prev => prev ? { ...prev, ...updates } : prev)
                setCycleSettingsMessage({ type: 'success', text: '已保存' })
                setTimeout(() => setCycleSettingsMessage(null), 2000)
                // 触发全局事件通知其他组件
                window.dispatchEvent(new Event('cycle-settings-changed'))
            } else {
                setCycleSettingsMessage({ type: 'error', text: result.message })
            }
        } catch (err) {
            setCycleSettingsMessage({ type: 'error', text: '保存失败' })
        } finally {
            setCycleSettingsSaving(false)
        }
    }

    // Team Members handlers
    const ROLE_CONFIG = {
        OWNER: { label: '所有者', icon: Crown, color: 'text-amber-600' },
        ADMIN: { label: '管理员', icon: Shield, color: 'text-sky-600' },
        MEMBER: { label: '成员', icon: UserIcon, color: 'text-gray-600' },
        EXTERNAL: { label: '外部成员', icon: Users, color: 'text-purple-600' },
    }

    const canEditRole = currentUserRole === 'OWNER'
    const humanMemberCount = React.useMemo(
        () => teamMembers.filter(isHumanWorkspaceMember).length,
        [teamMembers]
    )
    const aiMemberCount = React.useMemo(
        () => teamMembers.filter(isAiWorkspaceMember).length,
        [teamMembers]
    )

    const formatDate = (date: Date) => {
        return new Intl.DateTimeFormat('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date(date))
    }

    const formatPhone = (phone: string | null) => {
        if (!phone) return '-'
        if (phone.length === 11) {
            return `${phone.slice(0, 3)}****${phone.slice(7)}`
        }
        return phone
    }

    const handleRoleChange = async (userId: string, newRole: 'ADMIN' | 'MEMBER' | 'EXTERNAL') => {
        if (!currentContext.workspaceId) return
        setUpdatingRoleId(userId)
        try {
            const result = await updateMemberRole(userId, newRole, currentContext.workspaceId)
            if (result.success) {
                setTeamMembers(members =>
                    members.map(m => isHumanWorkspaceMember(m) && m.id === userId ? { ...m, role: newRole } : m)
                )
            } else {
                toast.error(result.message)
            }
        } catch (error) {
            console.error('Update role error:', error)
        } finally {
            setUpdatingRoleId(null)
        }
    }

    const handleRemoveMember = async (userId: string, memberName: string) => {
        if (!currentContext.workspaceId) return
        if (!confirm(`确定要移除成员 "${memberName}" 吗？`)) return

        setRemovingMemberId(userId)
        try {
            const result = await removeMember(currentContext.workspaceId, userId)
            if (result.success) {
                setTeamMembers(members => members.filter(m => !isHumanWorkspaceMember(m) || m.id !== userId))
            } else {
                toast.error(result.message)
            }
        } catch (error) {
            console.error('Remove member error:', error)
            toast.error('移除成员失败')
        } finally {
            setRemovingMemberId(null)
        }
    }

    const handleInviteMember = async () => {
        if (!currentContext.workspaceId || !inviteEmail.trim()) return

        // 简单的邮箱验证
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
        if (!emailRegex.test(inviteEmail.trim())) {
            setInviteError('请输入有效的邮箱地址')
            return
        }

        setIsInviting(true)
        setInviteError(null)
        try {
            const result = await createInvitation({
                workspaceId: currentContext.workspaceId,
                email: inviteEmail.trim(),
                role: inviteRole,
            })
            if (result.success && result.data) {
                const nextInvitation: PendingInvitationInfo = {
                    id: result.data.id,
                    email: result.data.email,
                    phone: result.data.phone,
                    role: result.data.role as PendingInvitationInfo['role'],
                    inviterName: session?.user?.name || null,
                    createdAt: result.data.createdAt,
                    expiresAt: result.data.expiresAt,
                }

                setPendingInvitations(prev => [
                    nextInvitation,
                    ...prev.filter(invitation => {
                        if (invitation.id === nextInvitation.id) {
                            return false
                        }

                        return !isSamePendingInvitationTarget(invitation, nextInvitation)
                    }),
                ])
                // 重置表单并关闭对话框
                setInviteEmail('')
                setInviteRole('MEMBER')
                setShowInviteDialog(false)
                toast.success('邀请已发送')
            } else {
                setInviteError(result.error || '邀请发送失败')
            }
        } catch (error) {
            console.error('Invite member error:', error)
            setInviteError('邀请发送失败')
        } finally {
            setIsInviting(false)
        }
    }

    const handleSavePassword = async () => {
        if (!session?.user?.id) return
        if (newPassword !== confirmPassword) {
            setPasswordMessage({ type: 'error', text: '密码不一致' })
            return
        }
        if (newPassword.length < 6) {
            setPasswordMessage({ type: 'error', text: '至少6位' })
            return
        }
        setIsSavingPassword(true)
        setPasswordMessage(null)
        try {
            const result = await changePassword(
                session.user.id,
                currentPassword,
                newPassword
            )
            if (result.success) {
                setCurrentPassword('')
                setNewPassword('')
                setConfirmPassword('')
                setPasswordMessage({ type: 'success', text: '已更新' })
                setTimeout(() => {
                    setPasswordMessage(null)
                    setShowPasswordDialog(false)
                }, 1500)
            } else {
                setPasswordMessage({ type: 'error', text: result.message })
            }
        } catch {
            setPasswordMessage({ type: 'error', text: '失败' })
        } finally {
            setIsSavingPassword(false)
        }
    }

    const handleDeleteAccount = () => {
        if (deleteConfirmName !== session?.user?.name) {
            toast.error('输入的用户名不匹配')
            return
        }
        toast.error('删除账号逻辑执行')
        setShowDeleteAlert(false)
        // clean up & redirect
    }

    // 移除 account 从列表，单独处理
    // 分组设置项
    const personalTabs: { id: CanonicalSettingsTab; label: string; icon: React.ElementType }[] = [
        { id: 'general', label: '通用', icon: Settings },
        { id: 'notifications', label: '通知', icon: GLOBAL_ICONS.notifications },
        // 导航设置：只有有权限的用户才能看到（EXTERNAL 角色无法看到）
        ...(navPermissions.canViewNavigation ? [{ id: 'navigation' as CanonicalSettingsTab, label: '侧边栏', icon: Compass }] : []),
    ]

    const tabGroups: { label: string; tabs: { id: CanonicalSettingsTab; label: string; icon: React.ElementType }[] }[] = [
        {
            label: '团队',
            tabs: [
                { id: 'workspace', label: '团队信息', icon: GLOBAL_ICONS.workspace },
                { id: 'team_members', label: '团队成员', icon: GLOBAL_ICONS.members },
            ]
        },
        {
            label: 'StartNoow AI',
            tabs: [
                { id: 'ai_basic_settings', label: '基础设置', icon: Sparkles },
                { id: 'ai_members', label: '智能成员', icon: Bot },
                { id: 'ai_skills', label: 'SKILL', icon: PackageOpen },
                { id: 'ai_mcp', label: 'MCP', icon: Cable },
                { id: 'weekly_plan', label: 'IRS', icon: GLOBAL_ICONS.weeklyPlan },
            ]
        },
    ]
    const availableTabGroups = tabGroups.map(group => ({
        ...group,
        tabs: group.tabs.filter(tab => isSettingsTabAvailable(tab.id)),
    }))
    const supportTabs: { id: 'help' | 'about'; label: string; icon: React.ElementType }[] = [
        { id: 'help', label: '帮助', icon: HelpCircle },
        { id: 'about', label: '关于', icon: Info },
    ]

    // 扁平化的 tabs 用于查找标签
    const allTabs = [...personalTabs, ...availableTabGroups.flatMap(g => g.tabs)]

    const userInitial = session?.user?.name?.charAt(0) || session?.user?.email?.charAt(0) || 'U'
    const userPlanLabel = getPlanName((session?.user as { plan?: string } | undefined)?.plan || 'FREE', 'cn')
    const activeTabTitle = activeTab === 'account'
        ? '用户信息'
        : activeTab === 'about'
            ? '关于'
            : activeTab === 'help'
                ? '帮助'
                : allTabs.find(t => t.id === activeTab)?.label
    const centeredTabs: CanonicalSettingsTab[] = ['account', 'general', 'notifications', 'navigation', 'weekly_plan', 'help', 'about']
    const mediumTabs: CanonicalSettingsTab[] = ['workspace', 'ai_basic_settings', 'ai_mcp']
    const contentWidthClass = centeredTabs.includes(activeTab)
        ? 'max-w-[760px]'
        : mediumTabs.includes(activeTab)
            ? 'max-w-[980px]'
            : 'max-w-[1280px]'

    const settingsSurface = (
        <>
            {!isPagePresentation && (
                <>
                    <DialogTitle className="sr-only">设置</DialogTitle>
                    <DialogDescription className="sr-only">管理您的账户偏好设置。</DialogDescription>

                    {/* Sidebar - Width 200px */}
                    <div className="w-[200px] shrink-0 overflow-y-auto overscroll-contain border-r bg-muted/40 px-2 py-3 [scrollbar-gutter:stable]">
                        {/* User Profile Card as Account Tab */}
                        <button
                            onClick={() => setActiveTab('account')}
                            className={cn(
                                "mb-4 flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors",
                                activeTab === 'account'
                                    ? "bg-accent text-accent-foreground"
                                    : "hover:bg-accent/50 text-muted-foreground hover:text-foreground"
                            )}
                        >
                            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold shrink-0 overflow-hidden">
                                {session?.user?.image ? (
                                    <img src={session.user.image} alt={session.user.name || 'User'} className="h-full w-full object-cover" />
                                ) : (
                                    userInitial
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium truncate">{session?.user?.name || '用户'}</div>
                                <div className="text-xs text-muted-foreground truncate opacity-70">{userPlanLabel}</div>
                            </div>
                        </button>

                        <div className="space-y-5">
                            {/* Personal tabs - no group header */}
                            <div className="space-y-0.5">
                                {personalTabs.map(tab => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={cn(
                                            "w-full flex items-center gap-3 px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
                                            activeTab === tab.id
                                                ? "bg-accent/80 text-foreground"
                                                : "text-muted-foreground/80 hover:bg-accent/40 hover:text-foreground"
                                        )}
                                    >
                                        <tab.icon className="h-4 w-4" />
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            {/* Grouped tabs with headers */}
                            {availableTabGroups.map((group) => (
                                <div key={group.label}>
                                    <div className="px-3 py-1 text-[10px] font-medium text-muted-foreground/60 uppercase tracking-wider">
                                        {group.label}
                                    </div>
                                    <div className="space-y-0.5">
                                        {group.tabs.map(tab => (
                                            <button
                                                key={tab.id}
                                                onClick={() => setActiveTab(tab.id)}
                                                className={cn(
                                                    "w-full flex items-center gap-3 px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
                                                    activeTab === tab.id
                                                        ? "bg-accent/80 text-foreground"
                                                        : "text-muted-foreground/80 hover:bg-accent/40 hover:text-foreground"
                                                )}
                                            >
                                                <tab.icon className="h-4 w-4" />
                                                {tab.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ))}

                            <div className="space-y-0.5">
                                {supportTabs.map(tab => (
                                    <button
                                        key={tab.id}
                                        onClick={() => setActiveTab(tab.id)}
                                        className={cn(
                                            "w-full flex items-center gap-3 px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
                                            activeTab === tab.id
                                                ? "bg-accent/80 text-foreground"
                                                : "text-muted-foreground/80 hover:bg-accent/40 hover:text-foreground"
                                        )}
                                    >
                                        <tab.icon className="h-4 w-4" />
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* Content Area - Flex 1 */}
            <div className={cn(
                "flex-1 overflow-y-auto bg-background",
                isPagePresentation && "h-full text-foreground"
            )}>
                <div className={cn(
                    "sticky top-0 z-50 border-b backdrop-blur-sm",
                    isPagePresentation
                        ? "border-border/50 bg-background/95 px-10 py-5"
                        : "bg-background/50 px-6 py-4"
                )}>
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                            <h2 className={cn(
                                "truncate font-semibold",
                                isPagePresentation ? "text-lg tracking-normal" : "text-base"
                            )}>
                                {activeTabTitle}
                            </h2>
                            {activeTab === 'workspace' && workspaceData ? (
                                <Badge
                                    variant="outline"
                                    className={getEnterpriseVerificationBadge(workspaceData.enterpriseVerificationStatus).className}
                                >
                                    {getEnterpriseVerificationBadge(workspaceData.enterpriseVerificationStatus).label}
                                </Badge>
                            ) : null}
                        </div>
                        {activeTab === 'workspace' && workspaceData && workspaceUserRole === 'OWNER' ? (
                            <Button
                                type="button"
                                variant={workspaceData.enterpriseVerificationStatus !== 'UNVERIFIED' ? 'outline' : 'default'}
                                size="sm"
                                className="shrink-0"
                                onClick={() => {
                                    setEnterpriseVerificationDialogOpen(true)
                                    setEnterpriseVerificationError(null)
                                }}
                            >
                                {workspaceData.enterpriseVerificationStatus !== 'UNVERIFIED' ? (
                                    <ShieldCheck className="mr-2 h-4 w-4" />
                                ) : (
                                    <Upload className="mr-2 h-4 w-4" />
                                )}
                                企业认证
                            </Button>
                        ) : activeTab === 'ai_members' ? (
                            <div className="flex shrink-0 items-center gap-2">
                                <Button
                                    type="button"
                                    variant="default"
                                    size="sm"
                                    onClick={() => window.dispatchEvent(new CustomEvent(AI_MEMBERS_CREATE_EVENT))}
                                >
                                    新增智能成员
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => window.dispatchEvent(new CustomEvent(AI_MEMBERS_OPEN_EXECUTION_EVENT))}
                                >
                                    打开 AI 执行页
                                </Button>
                            </div>
                        ) : activeTab === 'ai_skills' ? (
                            <Button
                                type="button"
                                variant="default"
                                size="sm"
                                onClick={() => window.dispatchEvent(new CustomEvent(AI_SKILLS_IMPORT_EVENT))}
                            >
                                导入 SKILL
                            </Button>
                        ) : null}
                    </div>
                </div>

                <div className={cn(
                    isPagePresentation
                        ? "mx-auto w-full px-10 py-8 pb-16"
                        : "p-6 pb-10",
                    isPagePresentation && contentWidthClass
                )}>
                            {activeTab === 'general' && <GeneralTab />}

                            {activeTab === 'account' && (
                                <AccountTab
                                    onShowPasswordDialog={() => setShowPasswordDialog(true)}
                                    onShowDeleteAlert={() => setShowDeleteAlert(true)}
                                />
                            )}

                            {activeTab === 'help' && <HelpTab />}

                            {activeTab === 'weekly_plan' && (
                                <div className="space-y-8 animate-in fade-in duration-300">
                                    {cycleSettingsLoading ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <Loader2 className="h-8 w-8 animate-spin mb-2" />
                                            <p>加载中...</p>
                                        </div>
                                    ) : !cycleSettings ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <AlertCircle className="h-8 w-8 text-destructive mb-2" />
                                            <p>加载设置失败</p>
                                            {cycleSettingsError && (
                                                <p className="text-xs text-red-500 mt-1 mb-2 max-w-[80%] text-center">
                                                    {cycleSettingsError}
                                                </p>
                                            )}
                                            <Button
                                                variant="link"
                                                onClick={() => {
                                                    setCycleSettingsLoading(true)
                                                    setCycleSettingsError(null)
                                                    getCycleSettings()
                                                        .then(setCycleSettings)
                                                        .catch(err => setCycleSettingsError(err instanceof Error ? err.message : '未知错误'))
                                                        .finally(() => setCycleSettingsLoading(false))
                                                }}
                                            >
                                                重试
                                            </Button>
                                        </div>
                                    ) : (
                                        <>
                                            {/* IRS 简介 */}
                                            <div className="rounded-2xl border border-sky-500/15 bg-linear-to-br from-sky-500/8 via-background to-emerald-500/8 p-5">
                                                <div>
                                                    <h3 className="text-sm font-semibold text-foreground">IRS 简介</h3>
                                                    <p className="mt-1 text-sm text-muted-foreground">
                                                        IRS 是 StartNoow 用来理解你个人工作节律、负荷强度与恢复窗口的基线系统。它会结合你的持续使用时长、已完成任务和周期表现，逐步校准出更稳定的个人工作画像。
                                                    </p>
                                                </div>
                                            </div>

                                            {/* 个人 IRS 基线校准 */}
                                            <div className="space-y-4">
                                                <div className="space-y-1">
                                                    <Label className="text-base">个人IRS基线校准</Label>
                                                    <p className="text-xs text-muted-foreground">
                                                        共 {totalIrsLevels} 个 Level，当前处于 Level {cycleSettings.unlockStatus.level}。
                                                    </p>
                                                </div>

                                                {/* 解锁状态提示 */}
                                                {cycleSettings.unlockStatus.level < 1 ? (
                                                    <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
                                                        <AlertCircle className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
                                                        <div className="space-y-1">
                                                            <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
                                                                个人 IRS 基线校准中
                                                            </p>
                                                            <p className="text-xs text-muted-foreground">
                                                                {(() => {
                                                                    const { completedTaskCount, weeksUsed, nextLevelRequirements } = cycleSettings.unlockStatus
                                                                    const remainingTasks = Math.max(0, (nextLevelRequirements?.tasks || 10) - completedTaskCount)
                                                                    const remainingWeeks = Math.max(0, (nextLevelRequirements?.weeks || 1) - weeksUsed)

                                                                    if (remainingWeeks > 0 && remainingTasks > 0) {
                                                                        return `还需 ${remainingWeeks} 周并完成 ${remainingTasks} 个任务。继续使用以积累数据，系统会持续校准你的个人 IRS 基线。`
                                                                    } else if (remainingWeeks > 0) {
                                                                        return `还需 ${remainingWeeks} 周。继续使用以完成基线校准。`
                                                                    } else if (remainingTasks > 0) {
                                                                        return `还需完成 ${remainingTasks} 个任务。`
                                                                    }
                                                                    return '即将解锁...'
                                                                })()}
                                                            </p>
                                                            <div className="flex items-center gap-2 mt-2">
                                                                <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                                                    <div
                                                                        className="h-full bg-amber-500 transition-all duration-300"
                                                                        style={{
                                                                            width: `${cycleSettings.unlockStatus.progressToNextLevel}%`
                                                                        }}
                                                                    />
                                                                </div>
                                                                <span className="text-xs text-muted-foreground">
                                                                    {cycleSettings.unlockStatus.progressToNextLevel}%
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-start gap-3 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                                                        <Check className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                                                        <div className="space-y-1">
                                                            <p className="text-sm font-medium text-green-600 dark:text-green-400">
                                                                Level {cycleSettings.unlockStatus.level} 已完成校准
                                                            </p>
                                                            <p className="text-xs text-muted-foreground">
                                                                {cycleSettings.unlockStatus.level === 1 && 'IRS 负载评估已就绪，周计划会持续基于当前基线运行。'}
                                                                {cycleSettings.unlockStatus.level === 2 && '动态基线已校准，Cooldown 建议已启用。'}
                                                                {cycleSettings.unlockStatus.level === 3 && 'AI 节奏分析完全就绪，所有功能已解锁。'}
                                                            </p>
                                                            {cycleSettings.unlockStatus.level < 3 && (
                                                                <div className="flex items-center gap-2 mt-2">
                                                                    <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                                                        <div
                                                                            className="h-full bg-green-500 transition-all duration-300"
                                                                            style={{
                                                                                width: `${cycleSettings.unlockStatus.progressToNextLevel}%`
                                                                            }}
                                                                        />
                                                                    </div>
                                                                    <span className="text-xs text-muted-foreground">
                                                                        Level {cycleSettings.unlockStatus.level + 1}: {cycleSettings.unlockStatus.progressToNextLevel}%
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="h-px bg-border/40" />

                                            {/* 冷却期 */}
                                            <div className="space-y-3">
                                                <div className="space-y-1">
                                                    <Label className="text-base">Cooldown冷却期</Label>
                                                    <p className="text-xs text-muted-foreground">
                                                        智能负载调节策略，由系统自动处理。
                                                    </p>
                                                </div>
                                                <div className="flex items-start gap-2 p-2.5 rounded-md bg-muted/50">
                                                    <RefreshCw className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                                                    <p className="text-xs text-muted-foreground">
                                                        当 AI 识别到当前或连续多周期中工作负荷过高，会自动启动冷却期调整下周期任务负荷以保持 IRS 稳定。
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="h-px bg-border/40" />

                                            {/* 自动调整周期任务 */}
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <Label className="text-base">自动调整任务</Label>
                                                    <p className="text-xs text-muted-foreground">
                                                        AI 将根据 IRS 负载分析自动调整周期内的任务安排。
                                                    </p>
                                                </div>
                                                <Switch
                                                    checked={cycleSettings.autoAdjustTasks}
                                                    onCheckedChange={(checked) => handleSaveCycleSetting({ autoAdjustTasks: checked })}
                                                    disabled={cycleSettingsSaving}
                                                />
                                            </div>

                                            {/* 保存状态提示 */}
                                            {cycleSettingsMessage && (
                                                <div className="pt-2">
                                                    <p className={cn(
                                                        "text-xs",
                                                        cycleSettingsMessage.type === 'success' ? 'text-green-500' : 'text-red-500'
                                                    )}>
                                                        {cycleSettingsMessage.text}
                                                    </p>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}

                            {activeTab === 'notifications' && <NotificationSettingsTab />}

                            {['orders', 'data'].includes(activeTab) && (
                                <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                    <Laptop className="h-10 w-10 mb-2 opacity-20" />
                                    <p>功能开发中...</p>
                                </div>
                            )}

                            {activeTab === 'workspace' && (
                                <div className="space-y-8 animate-in fade-in duration-300">
                                    {!currentContext.workspaceId ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <Building2 className="h-10 w-10 mb-2 opacity-20" />
                                            <p>请先选择一个团队</p>
                                        </div>
                                    ) : workspaceLoading ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <Loader2 className="h-8 w-8 animate-spin mb-2" />
                                            <p>加载中...</p>
                                        </div>
                                    ) : workspaceError ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <AlertCircle className="h-8 w-8 text-destructive mb-2" />
                                            <p>加载失败</p>
                                            <p className="text-xs text-red-500 mt-1">{workspaceError}</p>
                                            <Button
                                                variant="link"
                                                onClick={() => {
                                                    setWorkspaceData(null)
                                                    setWorkspaceError(null)
                                                }}
                                            >
                                                重试
                                            </Button>
                                        </div>
                                    ) : workspaceData ? (
                                        <>
                                            {(() => {
                                                const canEditWorkspace = workspaceUserRole === 'OWNER'
                                                const isEnterpriseVerified = workspaceData.enterpriseVerificationStatus !== 'UNVERIFIED'
                                                const verificationBadge = getEnterpriseVerificationBadge(workspaceData.enterpriseVerificationStatus)
                                                return (
                                                    <>
                                                        {/* 头像和名称 */}
                                                        <div className="flex flex-col gap-6">
                                                            <div
                                                                className={cn(
                                                                    "group relative h-20 w-20 rounded-xl flex items-center justify-center text-3xl font-bold shrink-0 overflow-hidden border border-border",
                                                                    workspaceData.logo ? "bg-muted text-muted-foreground" : cn("text-white", getAvatarColor(workspaceData.id)),
                                                                    canEditWorkspace ? "cursor-pointer" : "cursor-default"
                                                                )}
                                                                onClick={() => {
                                                                    if (canEditWorkspace && !isUploadingLogo) {
                                                                        workspaceLogoInputRef.current?.click()
                                                                    }
                                                                }}
                                                            >
                                                                {isUploadingLogo ? (
                                                                    <Loader2 className="h-8 w-8 animate-spin" />
                                                                ) : workspaceData.logo ? (
                                                                    <img src={workspaceData.logo} alt="Logo" className="h-full w-full object-cover" />
                                                                ) : (
                                                                    getAvatarInitials(workspaceData.name)
                                                                )}

                                                                {canEditWorkspace && !isUploadingLogo && (
                                                                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                                                        <span className="text-xs text-white">更换</span>
                                                                    </div>
                                                                )}
                                                                <input
                                                                    type="file"
                                                                    ref={workspaceLogoInputRef}
                                                                    className="hidden"
                                                                    accept="image/*"
                                                                    onChange={handleLogoUpload}
                                                                />
                                                            </div>
                                                            <div className="space-y-5 w-full">
                                                                {/* 团队名称 */}
                                                                <div className={cn("space-y-2", isEnterpriseVerified && "pb-1")}>
                                                                    <Label className="text-sm font-normal text-muted-foreground">
                                                                        {isEnterpriseVerified ? '企业名称' : '团队名称'}
                                                                    </Label>
                                                                    <div className="flex gap-2 items-center">
                                                                        <Input
                                                                            value={workspaceData.displayName || ''}
                                                                            onChange={(e) => setWorkspaceData(prev => prev ? { ...prev, displayName: e.target.value } : null)}
                                                                            onBlur={() => {
                                                                                const newDisplayName = workspaceData.displayName?.trim() || null
                                                                                handleSaveWorkspaceSetting({ displayName: newDisplayName })
                                                                            }}
                                                                            onKeyDown={(e) => {
                                                                                if (e.key === 'Enter') {
                                                                                    e.currentTarget.blur()
                                                                                }
                                                                            }}
                                                                            placeholder="例如：企业/工作室/团队名称"
                                                                            className={cn(
                                                                                "h-10",
                                                                                (!canEditWorkspace || isEnterpriseVerified) && "bg-muted cursor-not-allowed"
                                                                            )}
                                                                            disabled={workspaceSaving || !canEditWorkspace || isEnterpriseVerified}
                                                                            readOnly={!canEditWorkspace || isEnterpriseVerified}
                                                                        />
                                                                    </div>
                                                                    {isEnterpriseVerified && (
                                                                        <p className="text-xs text-muted-foreground">
                                                                            企业认证后，企业名称由营业执照识别结果锁定。
                                                                        </p>
                                                                    )}
                                                                </div>
                                                                {/* 简称（显示在侧边栏） */}
                                                                <div className="space-y-2">
                                                                    <Label className="text-sm font-normal text-muted-foreground">简称（显示在侧边栏）</Label>
                                                                    <div className="flex gap-2 items-center">
                                                                        <Input
                                                                            value={workspaceData.name}
                                                                            onChange={(e) => setWorkspaceData(prev => prev ? { ...prev, name: e.target.value } : null)}
                                                                            onBlur={() => {
                                                                                if (workspaceData.name.trim() && workspaceData.name.trim() !== originalWorkspaceName) {
                                                                                    handleSaveWorkspaceSetting({ name: workspaceData.name.trim() })
                                                                                }
                                                                            }}
                                                                            onKeyDown={(e) => {
                                                                                if (e.key === 'Enter') {
                                                                                    e.currentTarget.blur()
                                                                                }
                                                                            }}
                                                                            className={cn(
                                                                                "h-10",
                                                                                !canEditWorkspace && "bg-muted cursor-not-allowed"
                                                                            )}
                                                                            disabled={workspaceSaving || !canEditWorkspace}
                                                                            readOnly={!canEditWorkspace}
                                                                        />
                                                                        {canEditWorkspace && workspaceData.name.trim() !== originalWorkspaceName && (
                                                                            <Button
                                                                                size="icon"
                                                                                variant="ghost"
                                                                                className="h-9 w-9 text-green-600 hover:text-green-700 hover:bg-green-100 dark:hover:bg-green-900/30"
                                                                                onMouseDown={(e) => {
                                                                                    e.preventDefault()
                                                                                    if (workspaceData.name.trim()) {
                                                                                        handleSaveWorkspaceSetting({ name: workspaceData.name.trim() })
                                                                                    }
                                                                                }}
                                                                            >
                                                                                <Check className="h-4 w-4" />
                                                                            </Button>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                                {isEnterpriseVerified && workspaceData.taxId ? (
                                                                    <div className="space-y-2">
                                                                        <Label className="text-sm font-normal text-muted-foreground">统一社会信用代码</Label>
                                                                        <Input
                                                                            value={workspaceData.taxId}
                                                                            className="h-10 bg-muted cursor-not-allowed font-mono"
                                                                            disabled
                                                                            readOnly
                                                                        />
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                        </div>

                                                        <div className="h-px bg-border/40" />

                                                        {/* 描述 */}
                                                        <div className="space-y-3">
                                                            <div className="space-y-1">
                                                                <Label className="text-base">描述</Label>
                                                                <p className="text-xs text-muted-foreground">
                                                                    为团队添加描述，帮助成员了解团队的用途。
                                                                </p>
                                                            </div>
                                                            <div className={cn(
                                                                "border rounded-md overflow-hidden",
                                                                !canEditWorkspace && "bg-muted"
                                                            )}>
                                                                <AiEditor
                                                                    content={workspaceData.description || ''}
                                                                    onChange={(html) => {
                                                                        if (canEditWorkspace) {
                                                                            setWorkspaceData(prev => prev ? { ...prev, description: html } : null)
                                                                        }
                                                                    }}
                                                                    onBlur={() => {
                                                                        if (canEditWorkspace) {
                                                                            handleSaveWorkspaceSetting({ description: workspaceData.description || '' })
                                                                        }
                                                                    }}
                                                                    placeholder={canEditWorkspace ? "添加团队描述..." : "暂无描述"}
                                                                    minHeight="80px"
                                                                    variant="minimal"
                                                                    showBlockHandles={false}
                                                                    className="bg-background"
                                                                    editable={canEditWorkspace}
                                                                />
                                                            </div>
                                                        </div>

                                                        <div className="h-px bg-border/40" />

                                                        <div className="space-y-3">
                                                            <div className="space-y-1">
                                                                <Label className="text-base">团队时区</Label>
                                                                <p className="text-xs text-muted-foreground">
                                                                    新版 IRS 会按团队时区归档“本地日”，周末、恢复日和日级聚合都以这里为准。
                                                                </p>
                                                            </div>
                                                            <div className="flex gap-2 items-center">
                                                                <Input
                                                                    value={workspaceData.timezone}
                                                                    onChange={(e) => {
                                                                        if (canEditWorkspace) {
                                                                            setWorkspaceData(prev => prev ? { ...prev, timezone: e.target.value } : null)
                                                                        }
                                                                    }}
                                                                    onBlur={() => {
                                                                        if (canEditWorkspace) {
                                                                            const nextTimezone = workspaceData.timezone.trim() || 'UTC'
                                                                            if (nextTimezone !== workspaceData.timezone) {
                                                                                setWorkspaceData(prev => prev ? { ...prev, timezone: nextTimezone } : null)
                                                                            }
                                                                            handleSaveWorkspaceSetting({ timezone: nextTimezone })
                                                                        }
                                                                    }}
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === 'Enter') {
                                                                            e.currentTarget.blur()
                                                                        }
                                                                    }}
                                                                    placeholder="例如：Asia/Shanghai"
                                                                    className={cn(
                                                                        "h-10 font-mono",
                                                                        !canEditWorkspace && "bg-muted cursor-not-allowed"
                                                                    )}
                                                                    disabled={workspaceSaving || !canEditWorkspace}
                                                                    readOnly={!canEditWorkspace}
                                                                />
                                                                {canEditWorkspace && (
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        className="shrink-0"
                                                                        onClick={() => {
                                                                            const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
                                                                            setWorkspaceData(prev => prev ? { ...prev, timezone: browserTimeZone } : null)
                                                                            handleSaveWorkspaceSetting({ timezone: browserTimeZone })
                                                                        }}
                                                                    >
                                                                        使用当前时区
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="h-px bg-border/40" />

                                                        <div className="space-y-4">
                                                            <div className="space-y-1">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <Label className="text-base">自定义休息日</Label>
                                                                    {!canEditWorkspace && (
                                                                        <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground">
                                                                            仅 Owner 可设置
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <p className="text-xs text-muted-foreground">
                                                                    这里维护团队的自定义休息日。保存后会同步到所有成员日程的全天任务中。
                                                                </p>
                                                            </div>

                                                            <div className="flex flex-col gap-4 rounded-lg border border-border/60 bg-muted/20 p-4">
                                                                <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_auto] lg:items-end">
                                                                    <div className="space-y-1.5">
                                                                        <Label className="text-xs text-muted-foreground">日期区间</Label>
                                                                        <DateTimeRangePicker
                                                                            value={getWorkspaceCalendarDateRangeValue(workspaceCalendarStartDate, workspaceCalendarEndDate)}
                                                                            onChange={(value) => {
                                                                                if (value.start) {
                                                                                    setWorkspaceCalendarStartDate(formatLocalDateInputValue(value.start))
                                                                                }
                                                                                if (value.end) {
                                                                                    setWorkspaceCalendarEndDate(formatLocalDateInputValue(value.end))
                                                                                } else if (value.start) {
                                                                                    setWorkspaceCalendarEndDate(formatLocalDateInputValue(value.start))
                                                                                }
                                                                                if (!value.start && !value.end) {
                                                                                    setWorkspaceCalendarStartDate('')
                                                                                    setWorkspaceCalendarEndDate('')
                                                                                }
                                                                            }}
                                                                            showTime={false}
                                                                            placeholder="选择休息日期区间"
                                                                            startLabel="开始"
                                                                            endLabel="结束"
                                                                            buttonSize="default"
                                                                            buttonClassName="h-9 w-full"
                                                                            disabled={!canEditWorkspace || workspaceCalendarSaving}
                                                                        />
                                                                    </div>
                                                                    <div className="space-y-1.5">
                                                                        <Label className="text-xs text-muted-foreground">类型</Label>
                                                                        <Select
                                                                            value={workspaceCalendarDayType}
                                                                            onValueChange={(value) => setWorkspaceCalendarDayTypeState(value as WorkspaceCalendarDayOptionValue)}
                                                                            disabled={!canEditWorkspace || workspaceCalendarSaving}
                                                                        >
                                                                            <SelectTrigger className="h-9 w-full">
                                                                                <SelectValue />
                                                                            </SelectTrigger>
                                                                            <SelectContent>
                                                                                {WORKSPACE_CALENDAR_DAY_OPTIONS.map((option) => (
                                                                                    <SelectItem key={option.value} value={option.value}>
                                                                                        {option.label}
                                                                                    </SelectItem>
                                                                                ))}
                                                                            </SelectContent>
                                                                        </Select>
                                                                    </div>
                                                                    <Button
                                                                        type="button"
                                                                        onClick={handleSaveWorkspaceCalendarDay}
                                                                        disabled={!canEditWorkspace || workspaceCalendarSaving || !workspaceCalendarStartDate || !workspaceCalendarEndDate}
                                                                        className="h-9"
                                                                    >
                                                                        {workspaceCalendarSaving ? (
                                                                            <>
                                                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                                保存中
                                                                            </>
                                                                        ) : (
                                                                            '保存'
                                                                        )}
                                                                    </Button>
                                                                </div>

                                                                <div className="space-y-1">
                                                                    <Label className="text-xs text-muted-foreground">详情</Label>
                                                                    <Textarea
                                                                        value={workspaceCalendarDetail}
                                                                        onChange={(e) => setWorkspaceCalendarDetail(e.target.value)}
                                                                        placeholder="例如：端午节假期，公司统一休息。"
                                                                        className="min-h-20 resize-none bg-background"
                                                                        disabled={!canEditWorkspace || workspaceCalendarSaving}
                                                                        readOnly={!canEditWorkspace}
                                                                    />
                                                                    <p className="text-[11px] text-muted-foreground">
                                                                        这里的详情会展示在成员日程里的“休息日”全天任务详情中。
                                                                    </p>
                                                                </div>

                                                                <div className="space-y-2">
                                                                    <div className="text-sm font-medium text-foreground">当前区间自定义休息日</div>
                                                                    {workspaceCalendarLoading ? (
                                                                        <div className="flex items-center gap-2 rounded-md border border-dashed border-border/60 px-3 py-4 text-sm text-muted-foreground">
                                                                            <Loader2 className="h-4 w-4 animate-spin" />
                                                                            正在加载团队日历...
                                                                        </div>
                                                                    ) : workspaceCalendarError ? (
                                                                        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-3 text-sm text-destructive">
                                                                            {workspaceCalendarError}
                                                                        </div>
                                                                    ) : workspaceCalendarDays.length === 0 ? (
                                                                        <div className="rounded-md border border-dashed border-border/60 px-3 py-4 text-sm text-muted-foreground">
                                                                            当前区间还没有自定义休息日记录。
                                                                        </div>
                                                                    ) : (
                                                                        <div className="space-y-2">
                                                                            {workspaceCalendarDays.map((record) => (
                                                                                <div
                                                                                    key={record.id}
                                                                                    className="flex flex-col gap-3 rounded-md border border-border/60 bg-background/80 px-3 py-3 md:flex-row md:items-center md:justify-between"
                                                                                >
                                                                                    <div className="space-y-1">
                                                                                        <div className="flex flex-wrap items-center gap-2">
                                                                                            <span className="text-sm font-medium text-foreground">
                                                                                                {formatWorkspaceCalendarDisplayDate(record.date, workspaceData.timezone)}
                                                                                            </span>
                                                                                            <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", getWorkspaceCalendarDayTypeTone(record.dayType))}>
                                                                                                {getWorkspaceCalendarDayTypeLabel(record.dayType)}
                                                                                            </span>
                                                                                            <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                                                                                                {record.source}
                                                                                            </span>
                                                                                        </div>
                                                                                        {record.note ? (
                                                                                            <p className="text-xs text-muted-foreground line-clamp-2">
                                                                                                {record.note}
                                                                                            </p>
                                                                                        ) : null}
                                                                                    </div>
                                                                                    {canEditWorkspace ? (
                                                                                        <div className="flex gap-2 self-start">
                                                                                            <Button
                                                                                                type="button"
                                                                                                variant="ghost"
                                                                                                size="sm"
                                                                                                className="text-muted-foreground"
                                                                                                onClick={() => {
                                                                                                    const recordDate = formatDateInputValue(record.date, workspaceData.timezone)
                                                                                                    setWorkspaceCalendarStartDate(recordDate)
                                                                                                    setWorkspaceCalendarEndDate(recordDate)
                                                                                                    if (record.dayType === 'HOLIDAY' || record.dayType === 'OPTIONAL_REST' || record.dayType === 'OPTIONAL_WORKDAY') {
                                                                                                        setWorkspaceCalendarDayTypeState(record.dayType)
                                                                                                    }
                                                                                                    setWorkspaceCalendarDetail(record.note ?? '')
                                                                                                }}
                                                                                            >
                                                                                                编辑
                                                                                            </Button>
                                                                                            <Button
                                                                                                type="button"
                                                                                                variant="ghost"
                                                                                                size="sm"
                                                                                                className="text-muted-foreground"
                                                                                                onClick={() => void handleClearWorkspaceCalendarDay(formatDateInputValue(record.date, workspaceData.timezone))}
                                                                                                disabled={workspaceCalendarSaving}
                                                                                            >
                                                                                                清除
                                                                                            </Button>
                                                                                        </div>
                                                                                    ) : null}
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="h-px bg-border/40" />

                                                        {/* 工作空间信息 */}
                                                        <div className="space-y-4">
                                                            <h3 className="text-sm font-semibold text-muted-foreground">团队信息</h3>
                                                            <div className="space-y-2 text-sm">
                                                                <div className="flex justify-between">
                                                                    <span className="text-muted-foreground">标识符</span>
                                                                    <span className="font-mono">{workspaceData.slug}</span>
                                                                </div>
                                                                <div className="flex justify-between">
                                                                    <span className="text-muted-foreground">ID</span>
                                                                    <span className="font-mono text-xs">{workspaceData.id}</span>
                                                                </div>
                                                                <div className="flex justify-between">
                                                                    <span className="text-muted-foreground">IRS 时区</span>
                                                                    <span className="font-mono text-xs">{workspaceData.timezone}</span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* 保存状态提示 */}
                                                        {workspaceMessage && (
                                                            <div className="pt-2">
                                                                <p className={cn(
                                                                    "text-xs",
                                                                    workspaceMessage.type === 'success' ? 'text-green-500' : 'text-red-500'
                                                                )}>
                                                                    {workspaceMessage.text}
                                                                </p>
                                                            </div>
                                                        )}

                                                        <Dialog open={enterpriseVerificationDialogOpen} onOpenChange={(nextOpen) => {
                                                            setEnterpriseVerificationDialogOpen(nextOpen)
                                                            if (!nextOpen) {
                                                                setEnterpriseVerificationFile(null)
                                                                setEnterpriseVerificationError(null)
                                                            }
                                                        }}>
                                                            <DialogContent className="sm:max-w-md">
                                                                <DialogHeader>
                                                                    <DialogTitle>企业认证</DialogTitle>
                                                                    <DialogDescription>
                                                                        上传营业执照后，将自动识别企业名称和统一社会信用代码。
                                                                    </DialogDescription>
                                                                </DialogHeader>
                                                                <div className="space-y-4 py-2">
                                                                    {isEnterpriseVerified ? (
                                                                        <div className="rounded-md border border-border/60 bg-muted/30 px-3 py-3 text-sm">
                                                                            <div className="flex items-center gap-2 font-medium">
                                                                                {workspaceData.enterpriseVerificationStatus === 'DISPUTED' ? (
                                                                                    <FileWarning className="h-4 w-4 text-amber-600" />
                                                                                ) : (
                                                                                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                                                                                )}
                                                                                {verificationBadge.label}
                                                                            </div>
                                                                            <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                                                                                <p>企业名称：{workspaceData.displayName || '-'}</p>
                                                                                <p>统一社会信用代码：{workspaceData.taxId || '-'}</p>
                                                                            </div>
                                                                        </div>
                                                                    ) : null}
                                                                    <div className="space-y-2">
                                                                        <label
                                                                            htmlFor="enterprise-license-file"
                                                                            className={cn(
                                                                                "flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border/70 bg-muted/30 px-4 py-5 text-center transition-colors hover:border-primary/35 hover:bg-muted/45",
                                                                                enterpriseVerificationFile && "border-blue-300 bg-blue-50 hover:border-blue-400 hover:bg-blue-50",
                                                                                enterpriseVerificationSaving && "cursor-not-allowed opacity-60"
                                                                            )}
                                                                        >
                                                                            {enterpriseVerificationFile ? (
                                                                                enterpriseVerificationFile.type.startsWith('image/') ? (
                                                                                    <ImageIcon className="mb-2 h-6 w-6 text-blue-600" />
                                                                                ) : (
                                                                                    <FileText className="mb-2 h-6 w-6 text-blue-600" />
                                                                                )
                                                                            ) : (
                                                                                <Upload className="mb-2 h-6 w-6 text-muted-foreground" />
                                                                            )}
                                                                            <span className="text-sm font-medium">
                                                                                {enterpriseVerificationFile ? enterpriseVerificationFile.name : '点击选择营业执照文件'}
                                                                            </span>
                                                                            {!enterpriseVerificationFile ? (
                                                                                <span className="mt-1 text-xs text-muted-foreground">
                                                                                    PNG / JPG / JPEG / PDF
                                                                                </span>
                                                                            ) : null}
                                                                            <Input
                                                                                id="enterprise-license-file"
                                                                                type="file"
                                                                                accept="image/png,image/jpeg,application/pdf,.pdf"
                                                                                className="sr-only"
                                                                                onChange={(event) => {
                                                                                    setEnterpriseVerificationFile(event.target.files?.[0] ?? null)
                                                                                    setEnterpriseVerificationError(null)
                                                                                }}
                                                                                disabled={enterpriseVerificationSaving}
                                                                            />
                                                                        </label>
                                                                        {!enterpriseVerificationFile ? (
                                                                            <p className="text-xs text-muted-foreground">
                                                                                支持 PNG、JPG、JPEG、PDF，文件不超过 5MB。PDF 将识别第一页。
                                                                            </p>
                                                                        ) : null}
                                                                    </div>
                                                                    {enterpriseVerificationError ? (
                                                                        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                                                                            {enterpriseVerificationError}
                                                                        </div>
                                                                    ) : null}
                                                                </div>
                                                                <DialogFooter>
                                                                    {isEnterpriseVerified ? (
                                                                        <Button
                                                                            type="button"
                                                                            variant="outline"
                                                                            onClick={() => {
                                                                                setEnterpriseVerificationDialogOpen(false)
                                                                                setEnterpriseObjectionDialogOpen(true)
                                                                                setEnterpriseObjectionError(null)
                                                                            }}
                                                                            disabled={enterpriseVerificationSaving}
                                                                        >
                                                                            提出异议
                                                                        </Button>
                                                                    ) : null}
                                                                    <Button
                                                                        type="button"
                                                                        onClick={handleVerifyWorkspaceEnterprise}
                                                                        disabled={!enterpriseVerificationFile || enterpriseVerificationSaving}
                                                                    >
                                                                        {enterpriseVerificationSaving ? (
                                                                            <>
                                                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                                认证中
                                                                            </>
                                                                        ) : (
                                                                            '上传并认证'
                                                                        )}
                                                                    </Button>
                                                                </DialogFooter>
                                                            </DialogContent>
                                                        </Dialog>

                                                        <Dialog open={enterpriseObjectionDialogOpen} onOpenChange={(nextOpen) => {
                                                            setEnterpriseObjectionDialogOpen(nextOpen)
                                                            if (!nextOpen) {
                                                                setEnterpriseObjectionReason('')
                                                                setEnterpriseObjectionError(null)
                                                            }
                                                        }}>
                                                            <DialogContent className="sm:max-w-md">
                                                                <DialogHeader>
                                                                    <DialogTitle>提交认证异议</DialogTitle>
                                                                    <DialogDescription>
                                                                        异议会保留当前认证信息并记录原因，便于后续人工处理。
                                                                    </DialogDescription>
                                                                </DialogHeader>
                                                                <div className="space-y-3 py-2">
                                                                    <Textarea
                                                                        value={enterpriseObjectionReason}
                                                                        onChange={(event) => {
                                                                            setEnterpriseObjectionReason(event.target.value)
                                                                            setEnterpriseObjectionError(null)
                                                                        }}
                                                                        placeholder="请说明识别错误或需要人工核验的原因"
                                                                        className="min-h-[110px]"
                                                                        disabled={enterpriseObjectionSaving}
                                                                    />
                                                                    {enterpriseObjectionError ? (
                                                                        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                                                                            {enterpriseObjectionError}
                                                                        </div>
                                                                    ) : null}
                                                                </div>
                                                                <DialogFooter>
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        onClick={() => setEnterpriseObjectionDialogOpen(false)}
                                                                        disabled={enterpriseObjectionSaving}
                                                                    >
                                                                        取消
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        onClick={handleSubmitEnterpriseObjection}
                                                                        disabled={!enterpriseObjectionReason.trim() || enterpriseObjectionSaving}
                                                                    >
                                                                        {enterpriseObjectionSaving ? (
                                                                            <>
                                                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                                提交中
                                                                            </>
                                                                        ) : (
                                                                            '提交异议'
                                                                        )}
                                                                    </Button>
                                                                </DialogFooter>
                                                            </DialogContent>
                                                        </Dialog>

                                                        {/* 危险区域 - 解散团队 - 仅 OWNER 可见 */}
                                                        {canEditWorkspace && (
                                                            <>
                                                                <div className="h-px bg-border/40" />

                                                                <div className="space-y-4">
                                                                    <h3 className="text-sm font-semibold text-destructive">危险区域</h3>
                                                                    <div className="p-4 rounded-lg border border-destructive/30 bg-destructive/5">
                                                                        <div className="flex items-start justify-between gap-4">
                                                                            <div className="space-y-1">
                                                                                <p className="text-sm font-medium">解散团队</p>
                                                                                <p className="text-xs text-muted-foreground">
                                                                                    解散后，团队内的所有数据将被永久删除，此操作不可恢复。
                                                                                </p>
                                                                            </div>
                                                                            <Button
                                                                                variant="destructive"
                                                                                size="sm"
                                                                                onClick={() => {
                                                                                    setDeleteWorkspaceDialogOpen(true)
                                                                                    setDeleteWorkspaceConfirmName('')
                                                                                    setDeleteWorkspaceError(null)
                                                                                }}
                                                                            >
                                                                                解散团队
                                                                            </Button>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </>
                                                        )}

                                                        {/* 解散团队确认对话框 */}
                                                        <AlertDialog open={deleteWorkspaceDialogOpen} onOpenChange={setDeleteWorkspaceDialogOpen}>
                                                            <AlertDialogContent>
                                                                <AlertDialogHeader>
                                                                    <AlertDialogTitle className="text-destructive">解散团队</AlertDialogTitle>
                                                                    <AlertDialogDescription className="space-y-3">
                                                                        <p>
                                                                            此操作将永久解散团队 <strong className="text-foreground">{workspaceData?.name}</strong> 并删除其所有数据，包括项目、任务、文档等。此操作不可恢复。
                                                                        </p>
                                                                        <p>
                                                                            请输入团队名称 <strong className="text-foreground">{workspaceData?.name}</strong> 以确认解散：
                                                                        </p>
                                                                    </AlertDialogDescription>
                                                                </AlertDialogHeader>
                                                                <div className="py-2">
                                                                    <Input
                                                                        value={deleteWorkspaceConfirmName}
                                                                        onChange={(e) => {
                                                                            setDeleteWorkspaceConfirmName(e.target.value)
                                                                            setDeleteWorkspaceError(null)
                                                                        }}
                                                                        placeholder={workspaceData?.name}
                                                                        className={cn(
                                                                            deleteWorkspaceError && 'border-destructive focus-visible:ring-destructive'
                                                                        )}
                                                                        disabled={deleteWorkspaceLoading}
                                                                    />
                                                                    {deleteWorkspaceError && (
                                                                        <p className="text-xs text-destructive mt-2">{deleteWorkspaceError}</p>
                                                                    )}
                                                                </div>
                                                                <AlertDialogFooter>
                                                                    <AlertDialogCancel
                                                                        disabled={deleteWorkspaceLoading}
                                                                        onClick={() => {
                                                                            setDeleteWorkspaceConfirmName('')
                                                                            setDeleteWorkspaceError(null)
                                                                        }}
                                                                    >
                                                                        取消
                                                                    </AlertDialogCancel>
                                                                    <Button
                                                                        variant="destructive"
                                                                        onClick={handleDeleteWorkspace}
                                                                        disabled={deleteWorkspaceLoading || deleteWorkspaceConfirmName !== workspaceData?.name}
                                                                    >
                                                                        {deleteWorkspaceLoading ? (
                                                                            <>
                                                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                                删除中...
                                                                            </>
                                                                        ) : (
                                                                            '确认删除'
                                                                        )}
                                                                    </Button>
                                                                </AlertDialogFooter>
                                                            </AlertDialogContent>
                                                        </AlertDialog>
                                                    </>
                                                )
                                            })()}
                                        </>
                                    ) : null}
                                </div>
                            )}

                            {activeTab === 'team_members' && (
                                <div className="space-y-6 animate-in fade-in duration-300">
                                    {!currentContext.workspaceId ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <Users className="h-10 w-10 mb-2 opacity-20" />
                                            <p>请先选择一个团队</p>
                                        </div>
                                    ) : teamMembersLoading ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <Loader2 className="h-8 w-8 animate-spin mb-2" />
                                            <p>加载中...</p>
                                        </div>
                                    ) : teamMembersError ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <AlertCircle className="h-8 w-8 text-destructive mb-2" />
                                            <p>加载失败</p>
                                            <p className="text-xs text-red-500 mt-1">{teamMembersError}</p>
                                            <Button
                                                variant="link"
                                                onClick={() => {
                                                    setTeamMembers([])
                                                    setTeamMembersError(null)
                                                }}
                                            >
                                                重试
                                            </Button>
                                        </div>
                                    ) : teamMembers.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center h-[300px] text-muted-foreground">
                                            <Users className="h-10 w-10 mb-2 opacity-20" />
                                            <p>暂无团队成员</p>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="flex items-center justify-between">
                                                <div className="space-y-1">
                                                    <h3 className="text-sm font-semibold text-muted-foreground">
                                                        成员列表 ({teamMembers.length})
                                                    </h3>
                                                    <p className="text-xs text-muted-foreground">
                                                        人类成员 {humanMemberCount} ·智能成员 {aiMemberCount}
                                                    </p>
                                                </div>
                                                {canEditRole && (
                                                    <Button
                                                        size="sm"
                                                        onClick={() => setShowInviteDialog(true)}
                                                        className="gap-1.5"
                                                    >
                                                        <UserPlus className="h-4 w-4" />
                                                        邀请成员
                                                    </Button>
                                                )}
                                            </div>
                                            <Table>
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead>名称</TableHead>
                                                        <TableHead>手机号</TableHead>
                                                        <TableHead>角色</TableHead>
                                                        <TableHead>加入时间</TableHead>
                                                        {canEditRole && <TableHead className="w-16">操作</TableHead>}
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {teamMembers.map((member) => {
                                                        const isHumanMember = isHumanWorkspaceMember(member)
                                                        const roleConfig = isHumanMember
                                                            ? ROLE_CONFIG[member.role as keyof typeof ROLE_CONFIG]
                                                            : null
                                                        const RoleIcon = roleConfig?.icon || UserIcon
                                                        const isUpdating = isHumanMember && updatingRoleId === member.id
                                                        const isRemoving = isHumanMember && removingMemberId === member.id

                                                        return (
                                                            <TableRow key={member.id} className="h-12 border-none">
                                                                <TableCell className="font-medium">
                                                                    <div className="flex items-center gap-3">
                                                                        <div className={cn(
                                                                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                                                                            isHumanMember
                                                                                ? cn("text-white", getAvatarColor(member.id))
                                                                                : "bg-primary/10 text-primary"
                                                                        )}>
                                                                            {isHumanMember ? getAvatarInitials(member.name || member.email) : <Bot className="h-4 w-4" />}
                                                                        </div>
                                                                        <div className="min-w-0">
                                                                            <div className="truncate">
                                                                                {isHumanMember ? (member.name || member.email) : member.name}
                                                                            </div>
                                                                            <div className="text-xs text-muted-foreground truncate">
                                                                                {isHumanMember
                                                                                    ? member.email
                                                                                    : member.roleTitle || member.description || `代码: ${member.code}`}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                </TableCell>
                                                                <TableCell className="text-muted-foreground">
                                                                    {isHumanMember ? formatPhone(member.phone) : '智能成员'}
                                                                </TableCell>
                                                                <TableCell>
                                                                    {!isHumanMember ? (
                                                                        <div className="flex items-center justify-start h-8 gap-2">
                                                                            <Bot className="h-3.5 w-3.5 shrink-0 text-primary" />
                                                                            <span className="text-xs font-normal text-primary">
                                                                                {member.roleTitle || '智能成员'}
                                                                            </span>
                                                                        </div>
                                                                    ) : member.role === 'OWNER' || !canEditRole ? (
                                                                        <div className="flex items-center justify-start h-8 gap-2">
                                                                            <RoleIcon className={cn("h-3.5 w-3.5 shrink-0", roleConfig?.color || 'text-gray-600')} />
                                                                            <span className={cn("text-xs font-normal", roleConfig?.color || 'text-gray-600')}>
                                                                                {roleConfig?.label || member.role}
                                                                            </span>
                                                                        </div>
                                                                    ) : (
                                                                        <Select
                                                                            value={member.role}
                                                                            onValueChange={(value) => handleRoleChange(member.id, value as 'ADMIN' | 'MEMBER' | 'EXTERNAL')}
                                                                            disabled={isUpdating}
                                                                        >
                                                                            <SelectTrigger className="h-8 w-auto min-w-[90px] text-xs border-none shadow-none bg-transparent hover:bg-muted/50 focus:ring-0 pl-0 pr-2 gap-2 justify-start">
                                                                                {isUpdating ? (
                                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                                                                                ) : (
                                                                                    <SelectValue />
                                                                                )}
                                                                            </SelectTrigger>
                                                                            <SelectContent>
                                                                                <SelectItem value="ADMIN">
                                                                                    <div className="flex items-center gap-2">
                                                                                        <Shield className="h-3.5 w-3.5 text-sky-600" />
                                                                                        <span className="text-xs">管理员</span>
                                                                                    </div>
                                                                                </SelectItem>
                                                                                <SelectItem value="MEMBER">
                                                                                    <div className="flex items-center gap-2">
                                                                                        <UserIcon className="h-3.5 w-3.5 text-gray-600" />
                                                                                        <span className="text-xs">成员</span>
                                                                                    </div>
                                                                                </SelectItem>
                                                                                <SelectItem value="EXTERNAL">
                                                                                    <div className="flex items-center gap-2">
                                                                                        <Users className="h-3.5 w-3.5 text-purple-600" />
                                                                                        <span className="text-xs">外部成员</span>
                                                                                    </div>
                                                                                </SelectItem>
                                                                            </SelectContent>
                                                                        </Select>
                                                                    )}
                                                                </TableCell>
                                                                <TableCell className="text-muted-foreground text-sm">
                                                                    {formatDate(member.joinedAt)}
                                                                </TableCell>
                                                                {canEditRole && (
                                                                    <TableCell>
                                                                        {isHumanMember && member.role !== 'OWNER' && (
                                                                            <Button
                                                                                variant="ghost"
                                                                                size="icon"
                                                                                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                                                                onClick={() => handleRemoveMember(member.id, member.name || member.email)}
                                                                                disabled={isRemoving}
                                                                            >
                                                                                {isRemoving ? (
                                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                                ) : (
                                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                                )}
                                                                            </Button>
                                                                        )}
                                                                    </TableCell>
                                                                )}
                                                            </TableRow>
                                                        )
                                                    })}
                                                </TableBody>
                                            </Table>

                                            {/* 待处理邀请列表 */}
                                            {pendingInvitations.length > 0 && (
                                                <div className="mt-6 space-y-3">
                                                    <h3 className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
                                                        <Clock className="h-4 w-4" />
                                                        待处理邀请 ({pendingInvitations.length})
                                                    </h3>
                                                    <div className="space-y-2">
                                                        {pendingInvitations.map((invitation) => (
                                                            <div
                                                                key={invitation.id}
                                                                className="flex items-center justify-between p-3 rounded-lg border border-dashed border-muted-foreground/30 bg-muted/30"
                                                            >
                                                                <div className="flex items-center gap-3">
                                                                    <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">
                                                                        <Mail className="h-4 w-4 text-muted-foreground" />
                                                                    </div>
                                                                    <div>
                                                                        <p className="text-sm font-medium text-muted-foreground">
                                                                            {invitation.email || invitation.phone || '未知'}
                                                                        </p>
                                                                        <p className="text-xs text-muted-foreground/70">
                                                                            邀请为 {invitation.role === 'ADMIN' ? '管理员' : '成员'} · 等待接受
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                                <span className="text-xs px-2 py-1 rounded-full bg-amber-500/10 text-amber-600">
                                                                    待接受
                                                                </span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}

                            {activeTab === 'ai_basic_settings' && <AISettingsTab section="basics" />}

                            {activeTab === 'ai_mcp' && <AISettingsTab section="mcp" />}

                            {activeTab === 'ai_members' && <AISettingsTab section="members" />}

                            {activeTab === 'ai_skills' && <AISettingsTab section="skills" />}

                            {activeTab === 'navigation' && <NavigationTab />}

                            {activeTab === 'about' && <AboutTab />}
                        </div>
                    </div>
        </>
    )

    return (
        <>
            {isPagePresentation ? (
                settingsSurface
            ) : (
                <Dialog open={open} onOpenChange={onOpenChange}>
                    <DialogContent className="w-[800px]! max-w-[800px]! p-0 gap-0 h-[600px] overflow-hidden flex flex-row bg-background text-foreground">
                        {settingsSurface}
                    </DialogContent>
                </Dialog>
            )}

            {/* 修改密码 Dialog */}
            <Dialog open={showPasswordDialog} onOpenChange={setShowPasswordDialog}>
                <DialogContent className="sm:max-w-md bg-background text-foreground">
                    <DialogHeader>
                        <DialogTitle className="text-center text-xl">更改密码</DialogTitle>
                        <DialogDescription className="text-center">
                            密码长度至少为 6 个字符。
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <div className="space-y-2">
                            <Label>当前密码</Label>
                            <Input
                                type="password"
                                placeholder="当前密码"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>新密码</Label>
                            <Input
                                type="password"
                                placeholder="新密码"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>确认新密码</Label>
                            <Input
                                type="password"
                                placeholder="确认密码"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                            />
                        </div>
                        {passwordMessage && (
                            <p className={cn("text-sm text-center", passwordMessage.type === 'success' ? 'text-green-500' : 'text-red-500')}>
                                {passwordMessage.text}
                            </p>
                        )}
                    </div>
                    <div className="flex flex-col gap-2 w-full mt-2">
                        <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white" onClick={handleSavePassword} disabled={isSavingPassword}>
                            {isSavingPassword ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : '更改密码'}
                        </Button>
                        <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => setShowPasswordDialog(false)}>
                            移除密码 (暂不可用)
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* 删除账号 Alert Dialog */}
            <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>确定要删除账号吗？</AlertDialogTitle>
                        <AlertDialogDescription>
                            此操作无法撤销。这将永久删除您的账号和所有数据。
                            请输入您的用户名 <b>{session?.user?.name}</b> 以确认。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="py-2">
                        <Input
                            value={deleteConfirmName}
                            onChange={(e) => setDeleteConfirmName(e.target.value)}
                            placeholder="输入用户名确认"
                        />
                    </div>
                    <AlertDialogFooter>
                        <AlertDialogCancel>取消</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                handleDeleteAccount();
                            }}
                            className="bg-red-600 hover:bg-red-700"
                        >
                            删除账号
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* 邀请成员 Dialog */}
            <Dialog open={showInviteDialog} onOpenChange={(open) => {
                setShowInviteDialog(open)
                if (!open) {
                    setInviteEmail('')
                    setInviteRole('MEMBER')
                    setInviteError(null)
                }
            }}>
                <DialogContent className="sm:max-w-md bg-background text-foreground">
                    <DialogHeader>
                        <DialogTitle className="text-lg flex items-center gap-2">
                            <UserPlus className="h-5 w-5" />
                            邀请成员
                        </DialogTitle>
                        <DialogDescription>
                            输入用户邮箱发送邀请，对方接受后即可加入团队。
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <div className="space-y-2">
                            <Label>邮箱地址</Label>
                            <Input
                                type="email"
                                placeholder="user@example.com"
                                value={inviteEmail}
                                onChange={(e) => {
                                    setInviteEmail(e.target.value)
                                    setInviteError(null)
                                }}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>角色</Label>
                            <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as 'MEMBER' | 'ADMIN')}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="MEMBER">
                                        <span className="flex items-center gap-2">
                                            <UserIcon className="h-4 w-4 text-gray-600" />
                                            成员
                                        </span>
                                    </SelectItem>
                                    <SelectItem value="ADMIN">
                                        <span className="flex items-center gap-2">
                                            <Crown className="h-4 w-4 text-amber-600" />
                                            管理员
                                        </span>
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        {inviteError && (
                            <p className="text-sm text-destructive">{inviteError}</p>
                        )}
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setShowInviteDialog(false)}>
                            取消
                        </Button>
                        <Button onClick={handleInviteMember} disabled={isInviting || !inviteEmail.trim()}>
                            {isInviting ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    发送中...
                                </>
                            ) : (
                                '发送邀请'
                            )}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    )
}
