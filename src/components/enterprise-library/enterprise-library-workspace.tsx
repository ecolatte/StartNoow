'use client'

import * as React from 'react'
import type {
    KnowledgeIndexStatus,
    KnowledgeParseStatus,
    KnowledgeSourceType,
    KnowledgeSummaryStatus,
    SensitivityLevel,
} from '@prisma/client'
import {
    Archive,
    Activity,
    Bot,
    Check,
    Eye,
    File,
    FileArchive,
    FileImage,
    FileSpreadsheet,
    FileText,
    FileType,
    LibraryBig,
    Loader2,
    MoreHorizontal,
    RefreshCw,
    Save,
    Search,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Trash2,
    Upload,
    X,
    Wand2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { getAvatarInitials } from '@/lib/identifier'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip'
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import {
    archiveEnterpriseLibrarySourceAction,
    deleteEnterpriseLibrarySourceAction,
    generateEnterpriseAssetCandidatesAction,
    getEnterpriseLibraryActivitiesAction,
    getEnterpriseLibraryPermissions,
    getEnterpriseLibrarySourceDetailAction,
    listEnterpriseLibraryProjectsAction,
    listEnterpriseLibrarySourcesAction,
    retryEnterpriseLibraryParsingAction,
    updateEnterpriseAssetCandidateStatusAction,
    updateEnterpriseLibrarySourceAction,
} from '@/app/actions/enterprise-library'
import {
    ENTERPRISE_LIBRARY_ACCEPT,
    ENTERPRISE_LIBRARY_AGENT_TYPES,
    getReadableFileSize,
    KNOWLEDGE_SOURCE_TYPES,
    KNOWLEDGE_SOURCE_TYPE_LABELS,
    SENSITIVITY_LEVEL_LABELS,
    SENSITIVITY_LEVELS,
} from '@/lib/enterprise-library/config'
import { formatEnterpriseLibraryActivityDescription } from '@/lib/enterprise-library/activity-description'
import type {
    EnterpriseAssetCandidateItem,
    EnterpriseLibraryActivityItem,
    EnterpriseLibraryDetail,
    EnterpriseLibraryListFilters,
    EnterpriseLibraryListItem,
    EnterpriseLibraryPermissions,
} from '@/lib/enterprise-library/types'

type ProjectOption = {
    id: string
    name: string
    color: string | null
}

type PendingDelete = {
    id: string
    title: string
    mode: 'archive' | 'delete'
} | null

const ALL_VALUE = 'ALL'
const NONE_PROJECT_VALUE = '__none__'

const PARSE_STATUS_LABELS: Record<KnowledgeParseStatus, string> = {
    PENDING: '待解析',
    PROCESSING: '解析中',
    COMPLETED: '已解析',
    FAILED: '解析失败',
    SKIPPED: '已跳过',
}

const SUMMARY_STATUS_LABELS: Record<KnowledgeSummaryStatus, string> = {
    PENDING: '待摘要',
    PROCESSING: '摘要中',
    COMPLETED: '已摘要',
    FAILED: '摘要失败',
    SKIPPED: '已跳过',
}

const ASSET_STATUS_LABELS: Record<string, string> = {
    PENDING: '待处理',
    ACCEPTED: '已接受',
    REJECTED: '已拒绝',
    MERGED: '已合并',
    NEEDS_REVIEW: '需复核',
}

const ASSET_TYPE_LABELS: Record<string, string> = {
    contract_template: '合同模板',
    business_rule: '业务规则',
    faq_knowledge: 'FAQ 知识',
    product_knowledge: '产品知识',
    service_standard: '服务规范',
    sales_playbook: '销售打法',
    brand_asset: '品牌资产',
    project_experience: '项目经验',
    enterprise_knowledge: '企业知识',
}

const INDEX_STATUS_LABELS: Record<KnowledgeIndexStatus, string> = {
    PENDING: '待索引',
    PROCESSING: '索引中',
    COMPLETED: '已索引',
    FAILED: '索引失败',
    SKIPPED: '已跳过',
}

const CATEGORY_ITEMS: Array<{ value: KnowledgeSourceType | 'ALL'; label: string }> = [
    { value: 'ALL', label: '全部资料' },
    { value: 'COMPANY_INTRO', label: '企业介绍' },
    { value: 'PRODUCT_INFO', label: '产品资料' },
    { value: 'SERVICE_INFO', label: '服务资料' },
    { value: 'CONTRACT_TEMPLATE', label: '合同模板' },
    { value: 'POLICY', label: '制度规范' },
    { value: 'FAQ', label: 'FAQ' },
    { value: 'SALES_MATERIAL', label: '销售资料' },
    { value: 'BRAND_ASSET', label: '品牌资料' },
    { value: 'PROJECT_DOCUMENT', label: '项目资料' },
    { value: 'CUSTOM', label: '自定义' },
]

const EMPTY_PERMISSIONS: EnterpriseLibraryPermissions = {
    canCreate: false,
    canRead: false,
    canUpdate: false,
    canDelete: false,
    canManage: false,
}

function formatDateTime(value: Date | string | null | undefined): string {
    if (!value) return '-'
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) return '-'

    return new Intl.DateTimeFormat('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)
}

function getAgentLabel(value: string): string {
    return ENTERPRISE_LIBRARY_AGENT_TYPES.find((item) => item.value === value)?.label ?? value
}

function parseTagsInput(value: string): string[] {
    return value
        .split(/[,，\n]/)
        .map((item) => item.trim())
        .filter(Boolean)
}

function FileExtIcon({ ext, className }: { ext: string; className?: string }) {
    const normalized = ext.toLowerCase()
    if (normalized === 'pdf') return <FileType className={className} />
    if (normalized === 'docx' || normalized === 'md' || normalized === 'txt') return <FileText className={className} />
    if (normalized === 'xlsx') return <FileSpreadsheet className={className} />
    if (normalized === 'pptx') return <FileArchive className={className} />
    if (['png', 'jpg', 'jpeg'].includes(normalized)) return <FileImage className={className} />
    return <File className={className} />
}

function getStatusTone(status: string): string {
    switch (status) {
        case 'COMPLETED':
        case 'PROCESSED':
            return 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        case 'PROCESSING':
            return 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300'
        case 'FAILED':
            return 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
        case 'SKIPPED':
            return 'border-zinc-500/20 bg-zinc-500/10 text-zinc-600 dark:text-zinc-300'
        default:
            return 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300'
    }
}

function getSensitivityTone(level: SensitivityLevel): string {
    switch (level) {
        case 'PUBLIC':
            return 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
        case 'INTERNAL':
            return 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300'
        case 'CONFIDENTIAL':
            return 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300'
        case 'RESTRICTED':
            return 'border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300'
    }
}

function StatusBadge({ status, label }: { status: string; label: string }) {
    return (
        <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium', getStatusTone(status))}>
            {status === 'PROCESSING' ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
            {label}
        </span>
    )
}

function FilterSelect({
    value,
    onChange,
    placeholder,
    children,
}: {
    value: string
    onChange: (value: string) => void
    placeholder: string
    children: React.ReactNode
}) {
    return (
        <Select value={value} onValueChange={onChange}>
            <SelectTrigger size="sm" className="h-7 w-[132px] bg-background text-xs">
                <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent align="end">
                {children}
            </SelectContent>
        </Select>
    )
}

function AgentScopeSelector({
    value,
    disabled,
    onChange,
}: {
    value: string[]
    disabled?: boolean
    onChange: (next: string[]) => void
}) {
    const selected = React.useMemo(() => new Set(value), [value])

    return (
        <div className="grid grid-cols-2 gap-2">
            {ENTERPRISE_LIBRARY_AGENT_TYPES.map((agent) => {
                const checked = selected.has(agent.value)
                return (
                    <label
                        key={agent.value}
                        className={cn(
                            'flex h-8 items-center gap-2 rounded-md border border-border/60 px-2 text-xs transition-colors',
                            disabled ? 'opacity-50' : 'cursor-pointer hover:bg-muted/60',
                            checked && 'border-foreground/20 bg-muted'
                        )}
                    >
                        <Checkbox
                            checked={checked}
                            disabled={disabled}
                            onCheckedChange={(state) => {
                                const next = new Set(selected)
                                if (state === true) {
                                    next.add(agent.value)
                                } else {
                                    next.delete(agent.value)
                                }
                                onChange(Array.from(next))
                            }}
                        />
                        <span className="truncate">{agent.label}</span>
                    </label>
                )
            })}
        </div>
    )
}

function KnowledgeSourcePreview({ detail }: { detail: EnterpriseLibraryDetail }) {
    const ext = detail.file.fileExt.toLowerCase()
    const storageUrl = detail.file.storageUrl
    const textPreview = detail.extractedText?.trim()

    if (['png', 'jpg', 'jpeg'].includes(ext) && storageUrl) {
        return (
            <div className="overflow-hidden rounded-md border border-border/60 bg-muted/30">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={storageUrl} alt={detail.title} className="max-h-64 w-full object-contain" />
            </div>
        )
    }

    if (ext === 'pdf' && storageUrl) {
        return (
            <div className="overflow-hidden rounded-md border border-border/60 bg-muted/30">
                <iframe src={storageUrl} title={detail.title} className="h-64 w-full bg-background" />
            </div>
        )
    }

    if (textPreview) {
        return (
            <div className="max-h-64 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3">
                <pre className="whitespace-pre-wrap break-words text-xs leading-5 text-foreground/80">
                    {textPreview.slice(0, 6000)}
                    {textPreview.length > 6000 ? '\n\n...（仅显示前 6000 字）' : ''}
                </pre>
            </div>
        )
    }

    return (
        <div className="flex h-36 flex-col items-center justify-center rounded-md border border-dashed border-border/70 bg-muted/20 text-muted-foreground">
            <Eye className="mb-2 h-5 w-5 opacity-60" />
            <p className="text-xs">当前文件暂无可预览文本</p>
        </div>
    )
}

function ActivityTimeline({
    workspaceId,
    sourceId,
    refreshKey,
}: {
    workspaceId: string
    sourceId: string
    refreshKey?: number
}) {
    const [activities, setActivities] = React.useState<EnterpriseLibraryActivityItem[]>([])
    const [loading, setLoading] = React.useState(true)

    React.useEffect(() => {
        let active = true
        setLoading(true)

        void (async () => {
            const result = await getEnterpriseLibraryActivitiesAction(workspaceId, sourceId, { limit: 12 })
            if (!active) return
            if (result.success) {
                setActivities(result.activities)
            } else {
                setActivities([])
            }
            setLoading(false)
        })()

        return () => {
            active = false
        }
    }, [refreshKey, sourceId, workspaceId])

    return (
        <section className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Activity className="h-3.5 w-3.5" />
                审计时间线
            </div>
            <div className="rounded-md border border-border/50 bg-muted/20 p-3">
                {loading ? (
                    <div className="space-y-2">
                        {Array.from({ length: 3 }).map((_, index) => (
                            <div key={index} className="flex items-start gap-2">
                                <div className="h-5 w-5 shrink-0 rounded-full bg-muted" />
                                <div className="flex-1 space-y-1">
                                    <div className="h-3 w-4/5 rounded bg-muted" />
                                    <div className="h-3 w-1/3 rounded bg-muted" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : activities.length > 0 ? (
                    <div className="space-y-3">
                        {activities.map((activity, index) => {
                            const isLast = index === activities.length - 1
                            return (
                                <div key={activity.id} className="flex gap-2">
                                    <div className="relative flex flex-col items-center pt-0.5">
                                        <Avatar className="h-5 w-5 border border-background">
                                            <AvatarImage src={activity.user?.avatarUrl || undefined} />
                                            <AvatarFallback className="text-[8px]">
                                                {getAvatarInitials(activity.user?.name)}
                                            </AvatarFallback>
                                        </Avatar>
                                        {!isLast ? <div className="mt-1 h-4 w-px bg-border/50" /> : null}
                                    </div>
                                    <div className="min-w-0 flex-1 pb-0.5 text-xs">
                                        <p className="break-words leading-5 text-foreground/80">
                                            {formatEnterpriseLibraryActivityDescription(activity)}
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                            {formatDateTime(activity.createdAt)}
                                        </p>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                ) : (
                    <div className="py-3 text-center text-xs text-muted-foreground">
                        暂无审计记录
                    </div>
                )}
            </div>
        </section>
    )
}

function EnterpriseAssetCandidatesSection({
    candidates,
    canEdit,
    generating,
    updatingId,
    onGenerate,
    onStatusChange,
}: {
    candidates: EnterpriseAssetCandidateItem[]
    canEdit: boolean
    generating: boolean
    updatingId: string | null
    onGenerate: () => void
    onStatusChange: (candidateId: string, status: 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW') => void
}) {
    return (
        <section className="space-y-2">
            <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Wand2 className="h-3.5 w-3.5" />
                    企业资产候选
                </div>
                {canEdit ? (
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={onGenerate}
                        disabled={generating}
                    >
                        {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                        生成候选
                    </Button>
                ) : null}
            </div>

            <div className="space-y-2">
                {candidates.length > 0 ? (
                    candidates.map((candidate) => (
                        <div key={candidate.id} className="rounded-md border border-border/50 bg-muted/20 p-3">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <p className="truncate text-xs font-medium text-foreground">{candidate.title}</p>
                                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                                        {ASSET_TYPE_LABELS[candidate.assetType] ?? candidate.assetType} · 置信度 {Math.round(candidate.confidence * 100)}%
                                    </p>
                                </div>
                                <StatusBadge status={candidate.status} label={ASSET_STATUS_LABELS[candidate.status] ?? candidate.status} />
                            </div>
                            <p className="mt-2 line-clamp-4 text-xs leading-5 text-foreground/75">{candidate.content}</p>
                            {canEdit && candidate.status === 'PENDING' ? (
                                <div className="mt-3 flex items-center gap-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2 text-xs"
                                        disabled={updatingId === candidate.id}
                                        onClick={() => onStatusChange(candidate.id, 'ACCEPTED')}
                                    >
                                        {updatingId === candidate.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                        接受
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 px-2 text-xs"
                                        disabled={updatingId === candidate.id}
                                        onClick={() => onStatusChange(candidate.id, 'NEEDS_REVIEW')}
                                    >
                                        需复核
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 px-2 text-xs text-muted-foreground"
                                        disabled={updatingId === candidate.id}
                                        onClick={() => onStatusChange(candidate.id, 'REJECTED')}
                                    >
                                        拒绝
                                    </Button>
                                </div>
                            ) : null}
                        </div>
                    ))
                ) : (
                    <div className="rounded-md border border-dashed border-border/70 p-4 text-center text-xs text-muted-foreground">
                        暂无资产候选
                    </div>
                )}
            </div>
        </section>
    )
}

interface UploadDialogProps {
    open: boolean
    workspaceId: string
    projects: ProjectOption[]
    onOpenChange: (open: boolean) => void
    onUploaded: (sourceId?: string) => void
}

function UploadDialog({ open, workspaceId, projects, onOpenChange, onUploaded }: UploadDialogProps) {
    const [file, setFile] = React.useState<File | null>(null)
    const [title, setTitle] = React.useState('')
    const [description, setDescription] = React.useState('')
    const [tags, setTags] = React.useState('')
    const [sourceType, setSourceType] = React.useState<KnowledgeSourceType>('CUSTOM')
    const [sensitivityLevel, setSensitivityLevel] = React.useState<SensitivityLevel>('INTERNAL')
    const [projectId, setProjectId] = React.useState<string>(NONE_PROJECT_VALUE)
    const [uploading, setUploading] = React.useState(false)

    React.useEffect(() => {
        if (!open) {
            setFile(null)
            setTitle('')
            setDescription('')
            setTags('')
            setSourceType('CUSTOM')
            setSensitivityLevel('INTERNAL')
            setProjectId(NONE_PROJECT_VALUE)
            setUploading(false)
        }
    }, [open])

    const handleSubmit = async () => {
        if (!file || uploading) return

        setUploading(true)
        try {
            const formData = new FormData()
            formData.append('file', file)
            formData.append('workspaceId', workspaceId)
            formData.append('title', title)
            formData.append('description', description)
            formData.append('sourceType', sourceType)
            formData.append('sensitivityLevel', sensitivityLevel)
            formData.append('tags', tags)
            if (projectId !== NONE_PROJECT_VALUE) {
                formData.append('projectId', projectId)
            }

            const response = await fetch('/api/enterprise-library/upload', {
                method: 'POST',
                body: formData,
            })
            const result = await response.json() as {
                success: boolean
                message?: string
                data?: { sourceId?: string }
            }

            if (!response.ok || !result.success) {
                toast.error(result.message || '上传失败')
                return
            }

            toast.success(result.message || '资料已上传')
            onOpenChange(false)
            onUploaded(result.data?.sourceId)
        } catch (error) {
            console.error('[EnterpriseLibrary] Upload error:', error)
            toast.error('上传失败，请重试')
        } finally {
            setUploading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={(next) => !uploading && onOpenChange(next)}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="text-base">上传企业资料</DialogTitle>
                    <DialogDescription>
                        上传后会生成资料源，并在后台解析、摘要、切片和建立知识索引。
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border/70 bg-muted/25 px-4 py-6 text-center transition-colors hover:bg-muted/45">
                        <Upload className="mb-2 h-6 w-6 text-muted-foreground" />
                        <span className="text-sm font-medium">{file ? file.name : '选择文件'}</span>
                        <span className="mt-1 text-xs text-muted-foreground">
                            PDF / DOCX / XLSX / PPTX / PNG / JPG / MD / TXT
                        </span>
                        {file ? (
                            <span className="mt-1 text-xs text-muted-foreground">{getReadableFileSize(file.size)}</span>
                        ) : null}
                        <input
                            type="file"
                            accept={ENTERPRISE_LIBRARY_ACCEPT}
                            className="sr-only"
                            disabled={uploading}
                            onChange={(event) => {
                                const selected = event.currentTarget.files?.[0] ?? null
                                setFile(selected)
                                if (selected && !title.trim()) {
                                    setTitle(selected.name.replace(/\.[^.]+$/, ''))
                                }
                            }}
                        />
                    </label>

                    <div className="grid gap-3 md:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label className="text-xs">资料名称</Label>
                            <Input
                                value={title}
                                onChange={(event) => setTitle(event.target.value)}
                                placeholder="默认使用文件名"
                                className="h-8 text-sm"
                                disabled={uploading}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs">资料类型</Label>
                            <Select value={sourceType} onValueChange={(value) => setSourceType(value as KnowledgeSourceType)} disabled={uploading}>
                                <SelectTrigger className="h-8 w-full text-sm">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {KNOWLEDGE_SOURCE_TYPES.map((type) => (
                                        <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs">敏感等级</Label>
                            <Select value={sensitivityLevel} onValueChange={(value) => setSensitivityLevel(value as SensitivityLevel)} disabled={uploading}>
                                <SelectTrigger className="h-8 w-full text-sm">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {SENSITIVITY_LEVELS.map((level) => (
                                        <SelectItem key={level.value} value={level.value}>{level.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs">关联项目</Label>
                            <Select value={projectId} onValueChange={setProjectId} disabled={uploading}>
                                <SelectTrigger className="h-8 w-full text-sm">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={NONE_PROJECT_VALUE}>不关联项目</SelectItem>
                                    {projects.map((project) => (
                                        <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">描述</Label>
                        <Textarea
                            value={description}
                            onChange={(event) => setDescription(event.target.value)}
                            placeholder="可选，补充这份资料的业务背景"
                            className="min-h-20 resize-none text-sm"
                            disabled={uploading}
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">标签</Label>
                        <Input
                            value={tags}
                            onChange={(event) => setTags(event.target.value)}
                            placeholder="用逗号分隔，例如：合同，售前，SOP"
                            className="h-8 text-sm"
                            disabled={uploading}
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={uploading}>
                        取消
                    </Button>
                    <Button onClick={handleSubmit} disabled={!file || uploading}>
                        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        上传资料
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

interface DetailPanelProps {
    workspaceId: string
    detail: EnterpriseLibraryDetail | null
    loading: boolean
    permissions: EnterpriseLibraryPermissions
    projects: ProjectOption[]
    activityRefreshKey?: number
    onSave: (data: DetailFormState) => Promise<void>
    onRetry: () => Promise<void>
    onGenerateCandidates: () => Promise<void>
    onCandidateStatusChange: (candidateId: string, status: 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW') => Promise<void>
    onArchive: () => void
    onDelete: () => void
}

interface DetailFormState {
    title: string
    description: string
    sourceType: KnowledgeSourceType
    sensitivityLevel: SensitivityLevel
    tags: string
    allowedAgentTypes: string[]
    deniedAgentTypes: string[]
    canUseForExternalResponse: boolean
    requireHumanApproval: boolean
    projectId: string
}

function DetailPanel({
    workspaceId,
    detail,
    loading,
    permissions,
    projects,
    activityRefreshKey,
    onSave,
    onRetry,
    onGenerateCandidates,
    onCandidateStatusChange,
    onArchive,
    onDelete,
}: DetailPanelProps) {
    const [form, setForm] = React.useState<DetailFormState | null>(null)
    const [saving, setSaving] = React.useState(false)
    const [retrying, setRetrying] = React.useState(false)
    const [generatingCandidates, setGeneratingCandidates] = React.useState(false)
    const [updatingCandidateId, setUpdatingCandidateId] = React.useState<string | null>(null)
    const canEdit = permissions.canUpdate

    React.useEffect(() => {
        if (!detail) {
            setForm(null)
            return
        }

        setForm({
            title: detail.title,
            description: detail.description ?? '',
            sourceType: detail.sourceType,
            sensitivityLevel: detail.sensitivityLevel,
            tags: detail.tags.join('，'),
            allowedAgentTypes: detail.allowedAgentTypes,
            deniedAgentTypes: detail.deniedAgentTypes,
            canUseForExternalResponse: detail.canUseForExternalResponse,
            requireHumanApproval: detail.requireHumanApproval,
            projectId: detail.projectId ?? NONE_PROJECT_VALUE,
        })
    }, [detail])

    const setFormField = <K extends keyof DetailFormState>(key: K, value: DetailFormState[K]) => {
        setForm((prev) => prev ? { ...prev, [key]: value } : prev)
    }

    const handleSave = async () => {
        if (!form || saving) return
        setSaving(true)
        try {
            await onSave(form)
        } finally {
            setSaving(false)
        }
    }

    const handleRetry = async () => {
        if (retrying) return
        setRetrying(true)
        try {
            await onRetry()
        } finally {
            setRetrying(false)
        }
    }

    const handleGenerateCandidates = async () => {
        if (generatingCandidates) return
        setGeneratingCandidates(true)
        try {
            await onGenerateCandidates()
        } finally {
            setGeneratingCandidates(false)
        }
    }

    const handleCandidateStatusChange = async (candidateId: string, status: 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW') => {
        if (updatingCandidateId) return
        setUpdatingCandidateId(candidateId)
        try {
            await onCandidateStatusChange(candidateId, status)
        } finally {
            setUpdatingCandidateId(null)
        }
    }

    if (loading) {
        return (
            <div className="flex h-full min-h-0 flex-col">
                <SheetHeader className="shrink-0 border-b border-border/40 pr-12">
                    <SheetTitle className="text-sm">资料详情</SheetTitle>
                    <SheetDescription className="text-xs">正在加载资料详情</SheetDescription>
                </SheetHeader>
                <div className="space-y-3 p-4">
                    <Skeleton className="h-8 w-2/3" />
                    <Skeleton className="h-36 w-full" />
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-24 w-full" />
                </div>
            </div>
        )
    }

    if (!detail || !form) {
        return (
            <div className="flex h-full min-h-0 flex-col bg-background">
                <SheetHeader className="shrink-0 border-b border-border/40 pr-12">
                    <SheetTitle className="text-sm">资料详情</SheetTitle>
                    <SheetDescription className="text-xs">选择一份资料查看详情</SheetDescription>
                </SheetHeader>
                <div className="flex flex-1 flex-col items-center justify-center px-8 text-center text-muted-foreground">
                    <LibraryBig className="mb-3 h-8 w-8 opacity-40" />
                    <p className="text-sm">选择一份资料查看详情</p>
                </div>
            </div>
        )
    }

    const externalResponseDisabled = form.sensitivityLevel === 'CONFIDENTIAL' || form.sensitivityLevel === 'RESTRICTED'

    return (
        <div className="flex h-full min-h-0 flex-col bg-background">
            <SheetHeader className="shrink-0 border-b border-border/40 pr-12">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <SheetTitle className="truncate text-sm">资料详情</SheetTitle>
                        <SheetDescription className="truncate text-xs">
                            {detail.title}
                        </SheetDescription>
                    </div>
                    <div className="mr-1 shrink-0">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" disabled={!permissions.canDelete && !permissions.canUpdate}>
                                    <MoreHorizontal className="h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                {permissions.canUpdate && (
                                    <DropdownMenuItem onClick={handleRetry} disabled={retrying}>
                                        <RefreshCw className={cn('mr-2 h-4 w-4', retrying && 'animate-spin')} />
                                        重新解析
                                    </DropdownMenuItem>
                                )}
                                {permissions.canDelete && (
                                    <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem onClick={onArchive}>
                                            <Archive className="mr-2 h-4 w-4" />
                                            归档
                                        </DropdownMenuItem>
                                        <DropdownMenuItem variant="destructive" onClick={onDelete}>
                                            <Trash2 className="mr-2 h-4 w-4" />
                                            删除
                                        </DropdownMenuItem>
                                    </>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>
            </SheetHeader>

            <ScrollArea className="min-h-0 flex-1">
                <div className="space-y-5 p-4 pb-6">
                    <KnowledgeSourcePreview detail={detail} />

                    <section className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{detail.file.originalName}</p>
                                <p className="text-xs text-muted-foreground">
                                    {detail.file.fileExt.toUpperCase()} · {getReadableFileSize(detail.file.fileSize)}
                                </p>
                            </div>
                            <Badge variant="outline" className={cn('rounded-full', getSensitivityTone(form.sensitivityLevel))}>
                                {SENSITIVITY_LEVEL_LABELS[form.sensitivityLevel]}
                            </Badge>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                            <StatusBadge status={detail.parseStatus} label={PARSE_STATUS_LABELS[detail.parseStatus]} />
                            <StatusBadge status={detail.summaryStatus} label={SUMMARY_STATUS_LABELS[detail.summaryStatus]} />
                            <StatusBadge status={detail.indexStatus} label={INDEX_STATUS_LABELS[detail.indexStatus]} />
                        </div>
                    </section>

                    <section className="space-y-3">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                            <FileText className="h-3.5 w-3.5" />
                            基础信息
                        </div>
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs">资料名称</Label>
                                <Input
                                    value={form.title}
                                    onChange={(event) => setFormField('title', event.target.value)}
                                    disabled={!canEdit || saving}
                                    className="h-8 text-sm"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1.5">
                                    <Label className="text-xs">资料类型</Label>
                                    <Select
                                        value={form.sourceType}
                                        onValueChange={(value) => setFormField('sourceType', value as KnowledgeSourceType)}
                                        disabled={!canEdit || saving}
                                    >
                                        <SelectTrigger className="h-8 w-full text-sm">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {KNOWLEDGE_SOURCE_TYPES.map((type) => (
                                                <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs">敏感等级</Label>
                                    <Select
                                        value={form.sensitivityLevel}
                                        onValueChange={(value) => {
                                            const nextLevel = value as SensitivityLevel
                                            setForm((prev) => prev ? {
                                                ...prev,
                                                sensitivityLevel: nextLevel,
                                                canUseForExternalResponse:
                                                    nextLevel === 'CONFIDENTIAL' || nextLevel === 'RESTRICTED'
                                                        ? false
                                                        : prev.canUseForExternalResponse,
                                            } : prev)
                                        }}
                                        disabled={!canEdit || saving}
                                    >
                                        <SelectTrigger className="h-8 w-full text-sm">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {SENSITIVITY_LEVELS.map((level) => (
                                                <SelectItem key={level.value} value={level.value}>{level.label}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">关联项目</Label>
                                <Select
                                    value={form.projectId}
                                    onValueChange={(value) => setFormField('projectId', value)}
                                    disabled={!canEdit || saving}
                                >
                                    <SelectTrigger className="h-8 w-full text-sm">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={NONE_PROJECT_VALUE}>不关联项目</SelectItem>
                                        {projects.map((project) => (
                                            <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">描述</Label>
                                <Textarea
                                    value={form.description}
                                    onChange={(event) => setFormField('description', event.target.value)}
                                    disabled={!canEdit || saving}
                                    className="min-h-20 resize-none text-sm"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs">标签</Label>
                                <Input
                                    value={form.tags}
                                    onChange={(event) => setFormField('tags', event.target.value)}
                                    disabled={!canEdit || saving}
                                    placeholder="用逗号分隔"
                                    className="h-8 text-sm"
                                />
                            </div>
                        </div>
                    </section>

                    <section className="space-y-3">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                            <Bot className="h-3.5 w-3.5" />
                            AI 员工可用范围
                        </div>
                        <div className="space-y-2">
                            <p className="text-xs text-muted-foreground">允许使用</p>
                            <AgentScopeSelector
                                value={form.allowedAgentTypes}
                                disabled={!canEdit || saving}
                                onChange={(next) => setFormField('allowedAgentTypes', next)}
                            />
                            <p className="pt-2 text-xs text-muted-foreground">禁止使用</p>
                            <AgentScopeSelector
                                value={form.deniedAgentTypes}
                                disabled={!canEdit || saving}
                                onChange={(next) => setFormField('deniedAgentTypes', next)}
                            />
                        </div>
                    </section>

                    <section className="space-y-3">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            使用控制
                        </div>
                        <div className="space-y-3 rounded-md border border-border/50 p-3">
                            <div className="flex items-center justify-between gap-3">
                                <Label className="text-xs font-normal">可用于对外回复</Label>
                                <Switch
                                    checked={form.canUseForExternalResponse}
                                    disabled={!canEdit || saving || externalResponseDisabled}
                                    onCheckedChange={(checked) => setFormField('canUseForExternalResponse', checked)}
                                />
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <Label className="text-xs font-normal">需要人工确认</Label>
                                <Switch
                                    checked={form.requireHumanApproval}
                                    disabled={!canEdit || saving}
                                    onCheckedChange={(checked) => setFormField('requireHumanApproval', checked)}
                                />
                            </div>
                            {externalResponseDisabled ? (
                                <p className="text-xs text-amber-700 dark:text-amber-300">
                                    机密和高度敏感资料不能用于对外回复。
                                </p>
                            ) : null}
                        </div>
                    </section>

                    <section className="space-y-2">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                            <Sparkles className="h-3.5 w-3.5" />
                            摘要
                        </div>
                        <div className="rounded-md border border-border/50 bg-muted/20 p-3 text-xs leading-5 text-foreground/80 whitespace-pre-wrap">
                            {detail.summary || '暂无摘要'}
                        </div>
                    </section>

                    <EnterpriseAssetCandidatesSection
                        candidates={detail.assetCandidates}
                        canEdit={canEdit}
                        generating={generatingCandidates}
                        updatingId={updatingCandidateId}
                        onGenerate={handleGenerateCandidates}
                        onStatusChange={handleCandidateStatusChange}
                    />

                    <section className="space-y-2">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                            <FileText className="h-3.5 w-3.5" />
                            切片预览
                        </div>
                        <div className="space-y-2">
                            <div className="text-xs text-muted-foreground">
                                共 {detail.chunkCount} 个切片 · 估算 {detail.tokenCount ?? 0} tokens
                            </div>
                            {detail.chunks.length > 0 ? (
                                detail.chunks.map((chunk) => (
                                    <div key={chunk.id} className="rounded-md border border-border/50 p-3">
                                        <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                            <span>Chunk {chunk.chunkIndex + 1}</span>
                                            <StatusBadge status={chunk.embeddingStatus} label={chunk.embeddingStatus} />
                                        </div>
                                        <p className="line-clamp-4 text-xs leading-5 text-foreground/80">{chunk.content}</p>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-md border border-dashed border-border/70 p-4 text-center text-xs text-muted-foreground">
                                    暂无切片
                                </div>
                            )}
                        </div>
                    </section>

                    <ActivityTimeline
                        workspaceId={workspaceId}
                        sourceId={detail.id}
                        refreshKey={activityRefreshKey}
                    />

                    <section className="space-y-2 border-t border-border/40 pt-4 text-xs text-muted-foreground">
                        <div className="flex justify-between gap-3">
                            <span>上传人</span>
                            <span className="truncate text-foreground/80">{detail.file.uploadedByName || '-'}</span>
                        </div>
                        <div className="flex justify-between gap-3">
                            <span>上传时间</span>
                            <span>{formatDateTime(detail.file.uploadedAt)}</span>
                        </div>
                        <div className="flex justify-between gap-3">
                            <span>更新时间</span>
                            <span>{formatDateTime(detail.updatedAt)}</span>
                        </div>
                        {detail.lastError ? (
                            <div className="rounded-md border border-rose-500/20 bg-rose-500/10 p-2 text-rose-700 dark:text-rose-300">
                                {detail.lastError}
                            </div>
                        ) : null}
                    </section>
                </div>
            </ScrollArea>

            <SheetFooter className="shrink-0 border-t border-border/40 p-3">
                <Button className="w-full" onClick={handleSave} disabled={!canEdit || saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    保存资料设置
                </Button>
            </SheetFooter>
        </div>
    )
}

interface SourceRowProps {
    source: EnterpriseLibraryListItem
    selected: boolean
    canUpdate: boolean
    canDelete: boolean
    onSelect: () => void
    onPreview: () => void
    onRetry: () => void
    onArchive: () => void
    onDelete: () => void
}

function SourceRow({ source, selected, canUpdate, canDelete, onSelect, onPreview, onRetry, onArchive, onDelete }: SourceRowProps) {
    const agentText = source.allowedAgentTypes.length > 0
        ? source.allowedAgentTypes.slice(0, 2).map(getAgentLabel).join('、')
        : '未授权'
    const moreAgents = Math.max(0, source.allowedAgentTypes.length - 2)

    return (
        <div
            role="button"
            tabIndex={0}
            onClick={onSelect}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') onSelect()
            }}
            className={cn(
                'group grid min-h-14 grid-cols-[minmax(220px,1.45fr)_118px_96px_94px_120px_112px_98px_76px] items-center gap-3 border-b border-border/35 px-4 text-sm transition-colors',
                'hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-ring/30',
                selected && 'bg-muted/55'
            )}
        >
            <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border/50 bg-background">
                    <FileExtIcon ext={source.file.fileExt} className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{source.title}</p>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        <span className="shrink-0">{source.file.fileExt.toUpperCase()}</span>
                        <span>·</span>
                        <span className="truncate">{source.file.originalName}</span>
                    </div>
                </div>
            </div>

            <div className="min-w-0 text-xs text-muted-foreground">
                <span className="truncate">{KNOWLEDGE_SOURCE_TYPE_LABELS[source.sourceType]}</span>
                {source.project ? (
                    <div className="mt-0.5 flex items-center gap-1 truncate">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: source.project.color ?? '#9ca3af' }} />
                        <span className="truncate">{source.project.name}</span>
                    </div>
                ) : null}
            </div>

            <div>
                <Badge variant="outline" className={cn('rounded-full text-[11px]', getSensitivityTone(source.sensitivityLevel))}>
                    {SENSITIVITY_LEVEL_LABELS[source.sensitivityLevel]}
                </Badge>
            </div>

            <StatusBadge status={source.parseStatus} label={PARSE_STATUS_LABELS[source.parseStatus]} />

            <div className="min-w-0 text-xs text-muted-foreground">
                <span className={cn(source.allowedAgentTypes.length === 0 && 'text-amber-700 dark:text-amber-300')}>
                    {agentText}
                </span>
                {moreAgents > 0 ? <span> +{moreAgents}</span> : null}
            </div>

            <div className="min-w-0 text-xs text-muted-foreground">
                <p className="truncate">{source.file.uploadedByName || '-'}</p>
            </div>

            <div className="text-xs text-muted-foreground">{formatDateTime(source.updatedAt)}</div>

            <div className="flex items-center justify-end gap-1">
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label="预览资料"
                            className="opacity-80 group-hover:opacity-100"
                            onClick={(event) => {
                                event.stopPropagation()
                                onPreview()
                            }}
                        >
                            <Eye className="h-4 w-4" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="left">预览</TooltipContent>
                </Tooltip>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="更多操作"
                            className="opacity-70 group-hover:opacity-100"
                            onClick={(event) => event.stopPropagation()}
                        >
                            <MoreHorizontal className="h-4 w-4" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                        <DropdownMenuItem onClick={onPreview}>
                            <Eye className="mr-2 h-4 w-4" />
                            预览
                        </DropdownMenuItem>
                        {canUpdate ? (
                            <DropdownMenuItem onClick={onRetry}>
                                <RefreshCw className="mr-2 h-4 w-4" />
                                重新解析
                            </DropdownMenuItem>
                        ) : null}
                        {canDelete ? (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={onArchive}>
                                    <Archive className="mr-2 h-4 w-4" />
                                    归档
                                </DropdownMenuItem>
                                <DropdownMenuItem variant="destructive" onClick={onDelete}>
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    删除
                                </DropdownMenuItem>
                            </>
                        ) : null}
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </div>
    )
}

export function EnterpriseLibraryWorkspace({ workspaceId, isFocused = true }: { workspaceId: string; isFocused?: boolean }) {
    const [permissions, setPermissions] = React.useState<EnterpriseLibraryPermissions>(EMPTY_PERMISSIONS)
    const [sources, setSources] = React.useState<EnterpriseLibraryListItem[]>([])
    const [projects, setProjects] = React.useState<ProjectOption[]>([])
    const [detail, setDetail] = React.useState<EnterpriseLibraryDetail | null>(null)
    const [loading, setLoading] = React.useState(true)
    const [detailLoading, setDetailLoading] = React.useState(false)
    const [activityRefreshKey, setActivityRefreshKey] = React.useState(0)
    const [uploadOpen, setUploadOpen] = React.useState(false)
    const [pendingDelete, setPendingDelete] = React.useState<PendingDelete>(null)
    const [query, setQuery] = React.useState('')
    const [selectedId, setSelectedId] = React.useState<string | null>(null)
    const [detailOpen, setDetailOpen] = React.useState(false)
    const [filters, setFilters] = React.useState<EnterpriseLibraryListFilters>({
        sourceType: 'ALL',
        sensitivityLevel: 'ALL',
        parseStatus: 'ALL',
        agentType: 'ALL',
        fileExt: 'ALL',
    })

    useOperationScope({
        workspaceId,
        surface: 'enterprise-library',
        subView: detailOpen && selectedId ? 'detail' : 'list',
        rootEntity: { type: 'workspace', id: workspaceId },
        focusedEntity: detailOpen && selectedId ? { type: 'document', id: selectedId, name: detail?.title } : undefined,
        surfaceState: {
            query: query || undefined,
            sourceType: filters.sourceType,
            sensitivityLevel: filters.sensitivityLevel,
            parseStatus: filters.parseStatus,
            agentType: filters.agentType,
            sourceCount: sources.length,
        },
        enabled: isFocused,
    })

    const loadList = React.useCallback(async (options?: { keepLoading?: boolean; selectId?: string | null }) => {
        if (!workspaceId) return
        if (!options?.keepLoading) setLoading(true)

        try {
            const nextFilters: EnterpriseLibraryListFilters = {
                ...filters,
                query: query.trim() || undefined,
            }
            const [permissionResult, projectResult, listResult] = await Promise.all([
                getEnterpriseLibraryPermissions(workspaceId),
                listEnterpriseLibraryProjectsAction(workspaceId),
                listEnterpriseLibrarySourcesAction(workspaceId, nextFilters),
            ])

            setPermissions(permissionResult)
            setProjects(projectResult)

            if (!permissionResult.canRead) {
                setSources([])
                setSelectedId(null)
                setDetail(null)
                return
            }

            setSources(listResult)
            const nextSelectedId = options?.selectId !== undefined
                ? options.selectId
                : selectedId && listResult.some((source) => source.id === selectedId)
                    ? selectedId
                    : null
            setSelectedId(nextSelectedId ?? null)
        } catch (error) {
            console.error('[EnterpriseLibrary] Failed to load list:', error)
            toast.error('加载企业资料库失败')
        } finally {
            setLoading(false)
        }
    }, [filters, query, selectedId, workspaceId])

    React.useEffect(() => {
        const timer = window.setTimeout(() => {
            void loadList()
        }, 240)
        return () => window.clearTimeout(timer)
    }, [loadList])

    const loadDetail = React.useCallback(async (sourceId: string | null, options?: { quiet?: boolean }) => {
        if (!sourceId || !permissions.canRead) {
            setDetail(null)
            return
        }

        if (!options?.quiet) setDetailLoading(true)
        try {
            const result = await getEnterpriseLibrarySourceDetailAction(workspaceId, sourceId)
            setDetail(result)
        } catch (error) {
            console.error('[EnterpriseLibrary] Failed to load detail:', error)
            toast.error('加载资料详情失败')
        } finally {
            setDetailLoading(false)
        }
    }, [permissions.canRead, workspaceId])

    React.useEffect(() => {
        if (!detailOpen) return
        void loadDetail(selectedId)
    }, [detailOpen, loadDetail, selectedId])

    React.useEffect(() => {
        if (!sources.some((source) => source.parseStatus === 'PROCESSING' || source.summaryStatus === 'PROCESSING' || source.indexStatus === 'PROCESSING')) {
            return
        }

        const interval = window.setInterval(() => {
            void loadList({ keepLoading: true })
            if (detailOpen && selectedId) {
                void loadDetail(selectedId, { quiet: true })
            }
        }, 5000)

        return () => window.clearInterval(interval)
    }, [detailOpen, loadDetail, loadList, selectedId, sources])

    const selectedSource = React.useMemo(
        () => sources.find((source) => source.id === selectedId) ?? null,
        [selectedId, sources]
    )

    const stats = React.useMemo(() => {
        const completed = sources.filter((source) => source.parseStatus === 'COMPLETED').length
        const failed = sources.filter((source) => source.parseStatus === 'FAILED').length
        const indexed = sources.filter((source) => source.indexStatus === 'COMPLETED').length
        return { completed, failed, indexed }
    }, [sources])

    const sourceCounts = React.useMemo(() => {
        const counts = new Map<KnowledgeSourceType | 'ALL', number>()
        counts.set('ALL', sources.length)
        for (const source of sources) {
            counts.set(source.sourceType, (counts.get(source.sourceType) ?? 0) + 1)
        }
        return counts
    }, [sources])

    const updateFilter = <K extends keyof EnterpriseLibraryListFilters>(key: K, value: EnterpriseLibraryListFilters[K]) => {
        setFilters((prev) => ({ ...prev, [key]: value }))
        setSelectedId(null)
        setDetailOpen(false)
    }

    const handlePreview = (sourceId: string) => {
        if (sourceId !== selectedId) {
            setDetail(null)
            setDetailLoading(true)
        }
        setSelectedId(sourceId)
        setDetailOpen(true)
    }

    const handleSaveDetail = async (form: DetailFormState) => {
        if (!selectedId) return

        const result = await updateEnterpriseLibrarySourceAction(workspaceId, selectedId, {
            title: form.title,
            description: form.description || null,
            sourceType: form.sourceType,
            sensitivityLevel: form.sensitivityLevel,
            tags: parseTagsInput(form.tags),
            allowedAgentTypes: form.allowedAgentTypes,
            deniedAgentTypes: form.deniedAgentTypes,
            canUseForExternalResponse: form.canUseForExternalResponse,
            requireHumanApproval: form.requireHumanApproval,
            projectId: form.projectId === NONE_PROJECT_VALUE ? null : form.projectId,
        })

        if (!result.success) {
            toast.error(result.message || '保存失败')
            return
        }

        toast.success(result.message || '资料设置已更新')
        await loadList({ keepLoading: true, selectId: selectedId })
        await loadDetail(selectedId, { quiet: true })
        setActivityRefreshKey((key) => key + 1)
    }

    const handleRetry = async (sourceId = selectedId) => {
        if (!sourceId) return
        const result = await retryEnterpriseLibraryParsingAction(workspaceId, sourceId)
        if (!result.success) {
            toast.error(result.message || '重试失败')
            return
        }
        toast.success(result.message || '已开始重新解析')
        await loadList({ keepLoading: true, selectId: sourceId })
        await loadDetail(sourceId, { quiet: true })
        setActivityRefreshKey((key) => key + 1)
    }

    const handleGenerateCandidates = async () => {
        if (!selectedId) return
        const result = await generateEnterpriseAssetCandidatesAction(workspaceId, selectedId)
        if (!result.success) {
            toast.error(result.message || '生成资产候选失败')
            return
        }
        toast.success(result.message || '已生成企业资产候选')
        await loadDetail(selectedId, { quiet: true })
        setActivityRefreshKey((key) => key + 1)
    }

    const handleCandidateStatusChange = async (
        candidateId: string,
        status: 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW'
    ) => {
        if (!selectedId) return
        const result = await updateEnterpriseAssetCandidateStatusAction(workspaceId, candidateId, status)
        if (!result.success) {
            toast.error(result.message || '更新资产候选失败')
            return
        }
        toast.success(result.message || '资产候选状态已更新')
        await loadDetail(selectedId, { quiet: true })
        await loadList({ keepLoading: true, selectId: selectedId })
        setActivityRefreshKey((key) => key + 1)
    }

    const executeDelete = async () => {
        if (!pendingDelete) return
        const action = pendingDelete.mode === 'archive'
            ? archiveEnterpriseLibrarySourceAction
            : deleteEnterpriseLibrarySourceAction

        const result = await action(workspaceId, pendingDelete.id)
        if (!result.success) {
            toast.error(result.message || '操作失败')
            return
        }

        toast.success(result.message || '操作已完成')
        setPendingDelete(null)
        setActivityRefreshKey((key) => key + 1)
        const nextId = selectedId === pendingDelete.id ? null : selectedId
        await loadList({ keepLoading: true, selectId: nextId })
        if (selectedId === pendingDelete.id) {
            setDetail(null)
            setDetailOpen(false)
        }
    }

    if (!loading && !permissions.canRead) {
        return (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                你没有权限访问企业资料库
            </div>
        )
    }

    return (
        <div className="flex h-full flex-col overflow-hidden bg-background">
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-border/40 bg-background pl-9 pr-7">
                <div className="flex items-center gap-4">
                    <h1 className="text-sm font-normal text-foreground">企业资料库</h1>
                    <div className="hidden items-center gap-3 text-xs text-muted-foreground md:flex">
                        <span>{sources.length} 份资料</span>
                        <span>{stats.completed} 已解析</span>
                        <span>{stats.indexed} 已索引</span>
                        {stats.failed > 0 ? <span className="text-rose-600">{stats.failed} 失败</span> : null}
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <div className="relative w-64 rounded-md border border-border/70 bg-muted/65 shadow-xs transition-colors focus-within:border-ring/60 focus-within:bg-background">
                        <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/90" />
                        <Input
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="搜索文件名、摘要、标签..."
                            className="h-7 border-0 bg-transparent pl-8 text-xs shadow-none placeholder:text-muted-foreground/75 focus-visible:ring-0"
                        />
                    </div>
                    <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={() => loadList({ keepLoading: true })}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        刷新
                    </Button>
                    {permissions.canCreate ? (
                        <Button size="sm" className="h-7 px-2.5 text-xs" onClick={() => setUploadOpen(true)}>
                            <Upload className="h-3.5 w-3.5" />
                            上传资料
                        </Button>
                    ) : null}
                </div>
            </div>

            <div className="flex min-h-0 flex-1">
                <aside className="hidden w-52 shrink-0 border-r border-border/40 bg-muted/15 lg:flex lg:flex-col">
                    <div className="border-b border-border/40 p-3">
                        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            分类 / 筛选
                        </div>
                    </div>
                    <ScrollArea className="flex-1">
                        <div className="space-y-1 p-2">
                            {CATEGORY_ITEMS.map((item) => {
                                const active = (filters.sourceType ?? 'ALL') === item.value
                                const count = sourceCounts.get(item.value) ?? 0
                                return (
                                    <button
                                        key={item.value}
                                        type="button"
                                        onClick={() => updateFilter('sourceType', item.value)}
                                        className={cn(
                                            'flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-xs transition-colors',
                                            active ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'
                                        )}
                                    >
                                        <span className="truncate">{item.label}</span>
                                        <span className="text-[11px] text-muted-foreground">{count}</span>
                                    </button>
                                )
                            })}
                        </div>
                    </ScrollArea>
                </aside>

                <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    <div className="flex min-h-11 shrink-0 items-center justify-between gap-3 border-b border-border/40 px-4">
                        <div className="flex min-w-0 items-center gap-2">
                            <FilterSelect
                                value={(filters.sensitivityLevel as string) ?? ALL_VALUE}
                                onChange={(value) => updateFilter('sensitivityLevel', value as EnterpriseLibraryListFilters['sensitivityLevel'])}
                                placeholder="敏感等级"
                            >
                                <SelectItem value={ALL_VALUE}>全部敏感等级</SelectItem>
                                {SENSITIVITY_LEVELS.map((level) => (
                                    <SelectItem key={level.value} value={level.value}>{level.label}</SelectItem>
                                ))}
                            </FilterSelect>

                            <FilterSelect
                                value={(filters.parseStatus as string) ?? ALL_VALUE}
                                onChange={(value) => updateFilter('parseStatus', value as EnterpriseLibraryListFilters['parseStatus'])}
                                placeholder="解析状态"
                            >
                                <SelectItem value={ALL_VALUE}>全部解析状态</SelectItem>
                                {Object.entries(PARSE_STATUS_LABELS).map(([value, label]) => (
                                    <SelectItem key={value} value={value}>{label}</SelectItem>
                                ))}
                            </FilterSelect>

                            <FilterSelect
                                value={(filters.agentType as string) ?? ALL_VALUE}
                                onChange={(value) => updateFilter('agentType', value)}
                                placeholder="AI 员工"
                            >
                                <SelectItem value={ALL_VALUE}>全部 AI 员工</SelectItem>
                                {ENTERPRISE_LIBRARY_AGENT_TYPES.map((agent) => (
                                    <SelectItem key={agent.value} value={agent.value}>{agent.label}</SelectItem>
                                ))}
                            </FilterSelect>

                            <FilterSelect
                                value={(filters.fileExt as string) ?? ALL_VALUE}
                                onChange={(value) => updateFilter('fileExt', value)}
                                placeholder="文件类型"
                            >
                                <SelectItem value={ALL_VALUE}>全部文件类型</SelectItem>
                                {['pdf', 'docx', 'xlsx', 'pptx', 'png', 'jpg', 'jpeg', 'md', 'txt'].map((ext) => (
                                    <SelectItem key={ext} value={ext}>{ext.toUpperCase()}</SelectItem>
                                ))}
                            </FilterSelect>
                        </div>

                        {query || Object.values(filters).some((value) => value && value !== 'ALL') ? (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => {
                                    setQuery('')
                                    setFilters({
                                        sourceType: 'ALL',
                                        sensitivityLevel: 'ALL',
                                        parseStatus: 'ALL',
                                        agentType: 'ALL',
                                        fileExt: 'ALL',
                                    })
                                    setSelectedId(null)
                                    setDetailOpen(false)
                                }}
                            >
                                <X className="h-3.5 w-3.5" />
                                清除筛选
                            </Button>
                        ) : null}
                    </div>

                    <div className="hidden grid-cols-[minmax(220px,1.45fr)_118px_96px_94px_120px_112px_98px_76px] gap-3 border-b border-border/40 px-4 py-2 text-xs text-muted-foreground xl:grid">
                        <div>资料名称</div>
                        <div>资料类型</div>
                        <div>敏感等级</div>
                        <div>解析状态</div>
                        <div>可用 AI 员工</div>
                        <div>上传人</div>
                        <div>更新时间</div>
                        <div className="text-right">操作</div>
                    </div>

                    <ScrollArea className="flex-1">
                        {loading ? (
                            <div className="space-y-2 p-4">
                                {Array.from({ length: 8 }).map((_, index) => (
                                    <Skeleton key={index} className="h-14 w-full" />
                                ))}
                            </div>
                        ) : sources.length === 0 ? (
                            <div className="flex min-h-[420px] flex-col items-center justify-center px-6 text-center text-muted-foreground">
                                <LibraryBig className="mb-3 h-12 w-12 opacity-35" />
                                <p className="text-sm font-medium text-foreground">暂无企业资料</p>
                                <p className="mt-1 max-w-md text-xs leading-5">
                                    上传企业介绍、产品资料、合同模板或项目资料后，系统会解析文本、生成摘要和切片，作为企业知识资产的原料层。
                                </p>
                                {permissions.canCreate ? (
                                    <Button className="mt-4" size="sm" onClick={() => setUploadOpen(true)}>
                                        <Upload className="h-4 w-4" />
                                        上传第一份资料
                                    </Button>
                                ) : null}
                            </div>
                        ) : (
                            <div className="min-w-[940px]">
                                {sources.map((source) => (
                                    <SourceRow
                                        key={source.id}
                                        source={source}
                                        selected={source.id === selectedId}
                                        canUpdate={permissions.canUpdate}
                                        canDelete={permissions.canDelete}
                                        onSelect={() => setSelectedId(source.id)}
                                        onPreview={() => handlePreview(source.id)}
                                        onRetry={() => handleRetry(source.id)}
                                        onArchive={() => setPendingDelete({ id: source.id, title: source.title, mode: 'archive' })}
                                        onDelete={() => setPendingDelete({ id: source.id, title: source.title, mode: 'delete' })}
                                    />
                                ))}
                            </div>
                        )}
                    </ScrollArea>
                </main>

            </div>

            <UploadDialog
                open={uploadOpen}
                workspaceId={workspaceId}
                projects={projects}
                onOpenChange={setUploadOpen}
                onUploaded={(sourceId) => loadList({ keepLoading: true, selectId: sourceId ?? null })}
            />

            <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
                <SheetContent
                    side="right"
                    className="h-full w-[min(680px,calc(100vw-24px))] gap-0 p-0 sm:max-w-none"
                >
                    <DetailPanel
                        workspaceId={workspaceId}
                        detail={detail}
                        loading={detailLoading}
                        permissions={permissions}
                        projects={projects}
                        activityRefreshKey={activityRefreshKey}
                        onSave={handleSaveDetail}
                        onRetry={() => handleRetry(selectedId)}
                        onGenerateCandidates={handleGenerateCandidates}
                        onCandidateStatusChange={handleCandidateStatusChange}
                        onArchive={() => selectedSource && setPendingDelete({ id: selectedSource.id, title: selectedSource.title, mode: 'archive' })}
                        onDelete={() => selectedSource && setPendingDelete({ id: selectedSource.id, title: selectedSource.title, mode: 'delete' })}
                    />
                </SheetContent>
            </Sheet>

            <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => !open && setPendingDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2 text-base">
                            {pendingDelete?.mode === 'delete' ? <Trash2 className="h-4 w-4 text-destructive" /> : <Archive className="h-4 w-4" />}
                            {pendingDelete?.mode === 'delete' ? '删除资料' : '归档资料'}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {pendingDelete?.mode === 'delete'
                                ? `将软删除「${pendingDelete?.title ?? ''}」，资料不会再出现在列表中。`
                                : `将归档「${pendingDelete?.title ?? ''}」，后续可通过后台恢复。`}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>取消</AlertDialogCancel>
                        <AlertDialogAction
                            className={pendingDelete?.mode === 'delete' ? 'bg-destructive text-white hover:bg-destructive/90' : undefined}
                            onClick={executeDelete}
                        >
                            确认
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

export default EnterpriseLibraryWorkspace
