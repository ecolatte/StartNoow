'use client'

import * as React from 'react'
import {
    Archive,
    FileText,
    History,
    Loader2,
    PackageOpen,
    RefreshCw,
    Send,
    ShieldCheck,
    TriangleAlert,
    Upload,
    UserRound,
} from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmPopover } from '@/components/ui/confirm-popover'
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
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

const AI_SKILLS_IMPORT_EVENT = 'startnoow-ai-skills-import'

const EMPTY_IMPORT_FORM = {
    slug: '',
    version: '0.1.0',
    skillMarkdown: '',
    startnoowConfig: '',
    publish: true,
}

type SkillVersionItem = {
    id: string
    version: string
    status: string
    contentHash: string
    manifestSnapshot?: Record<string, unknown> | null
    startnoowConfig?: Record<string, unknown> | null
    packageStorageRef?: string | null
    publishedAt?: string | null
    createdAt: string
    updatedAt: string
}

type SkillDefinitionItem = {
    id: string
    workspaceId?: string | null
    ownerUserId?: string | null
    slug: string
    name: string
    description?: string | null
    sourceType: string
    upstreamUrl?: string | null
    status: string
    latestPublishedVersionId?: string | null
    createdAt: string
    updatedAt: string
    latestPublishedVersion?: SkillVersionItem | null
}

type SkillListResponse = {
    items: SkillDefinitionItem[]
}

type SkillVersionListResponse = {
    items: SkillVersionItem[]
}

type SkillImportResponse = {
    skill: SkillDefinitionItem
    version: SkillVersionItem
}

type SkillArchiveResponse = {
    skill: SkillDefinitionItem
    archivedVersionIds: string[]
    disabledBindingIds: string[]
}

type SkillImportFormState = typeof EMPTY_IMPORT_FORM

type AISkillSettingsPanelProps = {
    workspaceId: string | null
    workspaceName: string
    employees: unknown[]
    employeesLoading: boolean
    employeesError: string | null
    onRetryEmployees: () => void
}

function formatDateTime(value: string | null | undefined) {
    if (!value) return '未发布'

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return '无效时间'
    }

    return new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date)
}

function describeSkillSource(skill: SkillDefinitionItem) {
    if (!skill.ownerUserId) {
        return '系统'
    }

    return '我的'
}

function describeSkillStatus(status: string) {
    if (status === 'ARCHIVED') {
        return '已归档'
    }

    return '可用'
}

function describeVersionStatus(status: string) {
    if (status === 'DRAFT') {
        return '草稿'
    }

    if (status === 'ARCHIVED') {
        return '已归档'
    }

    return '已发布'
}

function getSkillStatusVariant(status: string): 'secondary' | 'outline' {
    return status === 'ACTIVE' ? 'secondary' : 'outline'
}

function getVersionStatusVariant(status: string): 'secondary' | 'outline' {
    return status === 'ARCHIVED' ? 'outline' : 'secondary'
}

function getSkillDescription(skill: SkillDefinitionItem) {
    return skill.description?.trim() || '未填写说明'
}

function getSkillVersionText(skill: Pick<SkillDefinitionItem, 'latestPublishedVersion' | 'latestPublishedVersionId'>) {
    if (skill.latestPublishedVersion?.version) {
        return skill.latestPublishedVersion.version
    }

    if (skill.latestPublishedVersionId) {
        return '已发布'
    }

    return '无发布版'
}

function parseOptionalJson(rawValue: string) {
    const trimmed = rawValue.trim()
    if (!trimmed) {
        return
    }

    JSON.parse(trimmed)
}

function buildRequestUrl(path: string, query: Record<string, string | boolean | undefined>) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) {
            params.set(key, String(value))
        }
    }

    const queryString = params.toString()
    return queryString ? `${path}?${queryString}` : path
}

async function readJsonResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
    const payload = await response.json().catch(() => null)

    if (!response.ok) {
        throw new Error(payload?.error ?? fallbackMessage)
    }

    return payload as T
}

async function fetchSkillVersions(skillDefinitionId: string, includeArchived: boolean) {
    const response = await fetch(buildRequestUrl(`/api/ai/skills/${encodeURIComponent(skillDefinitionId)}/versions`, {
        includeArchived,
    }))

    return readJsonResponse<SkillVersionListResponse>(response, '读取 Skill 版本失败')
}

function SettingsSectionRow({
    icon,
    title,
    description,
    action,
    children,
}: {
    icon: React.ReactNode
    title: string
    description?: string
    action?: React.ReactNode
    children?: React.ReactNode
}) {
    return (
        <div className="py-5 first:pt-0 last:pb-0">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="max-w-[760px] space-y-1">
                    <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                        {icon}
                        <span>{title}</span>
                    </div>
                    {description ? (
                        <p className="text-sm leading-6 text-muted-foreground">
                            {description}
                        </p>
                    ) : null}
                </div>
                {action ? <div className="shrink-0">{action}</div> : null}
            </div>
            {children ? <div className="mt-4">{children}</div> : null}
        </div>
    )
}

function PanelErrorCallout({
    title,
    message,
    onRetry,
}: {
    title: string
    message: string
    onRetry: () => void
}) {
    return (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-4 text-destructive">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-destructive/30 bg-background/80 text-destructive">
                    <TriangleAlert className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                    <div className="space-y-2">
                        <Badge variant="outline" className="border-destructive/30 bg-destructive/10 text-destructive">
                            加载失败
                        </Badge>
                        <p className="text-sm font-semibold leading-6">{title}</p>
                        <p className="text-sm leading-6 text-destructive/90">{message}</p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                        刷新重试
                    </Button>
                </div>
            </div>
        </div>
    )
}

function SkillLibraryList({
    title,
    emptyText,
    skills,
    onOpenVersions,
    onArchiveSkill,
    archivingSkillId,
}: {
    title: string
    emptyText: string
    skills: SkillDefinitionItem[]
    onOpenVersions: (skill: SkillDefinitionItem) => void
    onArchiveSkill: (skill: SkillDefinitionItem) => void
    archivingSkillId: string | null
}) {
    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium text-foreground">{title}</h3>
                <Badge variant="outline">{skills.length}</Badge>
            </div>

            {skills.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                    {emptyText}
                </div>
            ) : (
                <div className="overflow-hidden rounded-lg border border-border/60 bg-background">
                    <div className="divide-y divide-border/50">
                        {skills.map((skill) => {
                            const isUserSkill = Boolean(skill.ownerUserId)

                            return (
                                <div key={skill.id} className={cn(
                                    'flex flex-col gap-4 px-4 py-4 lg:flex-row lg:items-start lg:justify-between',
                                    skill.status === 'ARCHIVED' ? 'bg-muted/20 opacity-75' : ''
                                )}>
                                    <div className="min-w-0 flex-1 space-y-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <div className="truncate text-sm font-medium text-foreground">{skill.name}</div>
                                            <Badge variant="outline">{describeSkillSource(skill)}</Badge>
                                            <Badge variant={getSkillStatusVariant(skill.status)}>
                                                {describeSkillStatus(skill.status)}
                                            </Badge>
                                            {skill.latestPublishedVersionId ? (
                                                <Badge variant="secondary">v{getSkillVersionText(skill)}</Badge>
                                            ) : (
                                                <Badge variant="outline">未发布</Badge>
                                            )}
                                        </div>
                                        <p className="text-xs leading-5 text-muted-foreground">{getSkillDescription(skill)}</p>
                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                            <span className="font-mono">{skill.slug}</span>
                                            <span>更新：{formatDateTime(skill.updatedAt)}</span>
                                            <span>发布：{formatDateTime(skill.latestPublishedVersion?.publishedAt)}</span>
                                        </div>
                                    </div>

                                    <div className="flex shrink-0 flex-wrap gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => onOpenVersions(skill)}
                                        >
                                            <History className="mr-2 h-4 w-4" />
                                            版本
                                        </Button>
                                        {isUserSkill && skill.status === 'ACTIVE' ? (
                                            <ConfirmPopover
                                                title="归档 Skill"
                                                description="归档后，新运行不会再加载这个 Skill。历史运行仍保留当时的版本快照。"
                                                confirmText="确认归档"
                                                onConfirm={() => onArchiveSkill(skill)}
                                                disabled={archivingSkillId === skill.id}
                                            >
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={archivingSkillId === skill.id}
                                                >
                                                    {archivingSkillId === skill.id ? (
                                                        <>
                                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                            归档中...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Archive className="mr-2 h-4 w-4" />
                                                            归档
                                                        </>
                                                    )}
                                                </Button>
                                            </ConfirmPopover>
                                        ) : null}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}
        </div>
    )
}

export function AISkillSettingsPanel({
    workspaceId,
    workspaceName,
    employees,
    employeesLoading,
    employeesError,
    onRetryEmployees,
}: AISkillSettingsPanelProps) {
    void employees
    void employeesLoading
    void employeesError
    void onRetryEmployees

    const [skillsLoading, setSkillsLoading] = React.useState(false)
    const [skillsError, setSkillsError] = React.useState<string | null>(null)
    const [skills, setSkills] = React.useState<SkillDefinitionItem[]>([])
    const [importDialogOpen, setImportDialogOpen] = React.useState(false)
    const [importForm, setImportForm] = React.useState<SkillImportFormState>(EMPTY_IMPORT_FORM)
    const [importingSkill, setImportingSkill] = React.useState(false)
    const [archivingSkillId, setArchivingSkillId] = React.useState<string | null>(null)
    const [versionDialogSkill, setVersionDialogSkill] = React.useState<SkillDefinitionItem | null>(null)
    const [skillVersionsLoading, setSkillVersionsLoading] = React.useState(false)
    const [skillVersionsError, setSkillVersionsError] = React.useState<string | null>(null)
    const [skillVersions, setSkillVersions] = React.useState<SkillVersionItem[]>([])
    const [publishingVersionId, setPublishingVersionId] = React.useState<string | null>(null)
    const [archivingVersionId, setArchivingVersionId] = React.useState<string | null>(null)

    const systemSkills = React.useMemo(
        () => skills.filter((skill) => !skill.ownerUserId),
        [skills]
    )
    const userSkills = React.useMemo(
        () => skills.filter((skill) => Boolean(skill.ownerUserId)),
        [skills]
    )
    const publishedSkillCount = React.useMemo(
        () => skills.filter((skill) => skill.status === 'ACTIVE' && Boolean(skill.latestPublishedVersionId)).length,
        [skills]
    )

    const loadSkills = React.useCallback(async () => {
        if (!workspaceId) {
            setSkills([])
            setSkillsError(null)
            setSkillsLoading(false)
            return
        }

        setSkillsLoading(true)
        setSkillsError(null)

        try {
            const response = await fetch(buildRequestUrl('/api/ai/skills', {
                includeBuiltIn: true,
            }))
            const payload = await readJsonResponse<SkillListResponse>(response, '读取 Skill 列表失败')
            setSkills(payload.items ?? [])
        } catch (error) {
            console.error('Failed to load skills', error)
            setSkillsError(error instanceof Error ? error.message : '读取 Skill 列表失败')
        } finally {
            setSkillsLoading(false)
        }
    }, [workspaceId])

    const loadSkillVersions = React.useCallback(async (skillDefinitionId: string) => {
        if (!skillDefinitionId) {
            setSkillVersions([])
            setSkillVersionsError(null)
            setSkillVersionsLoading(false)
            return
        }

        setSkillVersionsLoading(true)
        setSkillVersionsError(null)

        try {
            const payload = await fetchSkillVersions(skillDefinitionId, true)
            setSkillVersions(payload.items ?? [])
        } catch (error) {
            console.error('Failed to load skill versions', error)
            setSkillVersionsError(error instanceof Error ? error.message : '读取 Skill 版本失败')
        } finally {
            setSkillVersionsLoading(false)
        }
    }, [])

    React.useEffect(() => {
        void loadSkills()
    }, [loadSkills])

    React.useEffect(() => {
        const handleOpenImport = () => setImportDialogOpen(true)

        window.addEventListener(AI_SKILLS_IMPORT_EVENT, handleOpenImport)
        return () => {
            window.removeEventListener(AI_SKILLS_IMPORT_EVENT, handleOpenImport)
        }
    }, [])

    const updateImportForm = React.useCallback(<K extends keyof SkillImportFormState>(
        field: K,
        value: SkillImportFormState[K]
    ) => {
        setImportForm((current) => ({
            ...current,
            [field]: value,
        }))
    }, [])

    const handleImportDialogOpenChange = React.useCallback((open: boolean) => {
        setImportDialogOpen(open)
        if (!open && !importingSkill) {
            setImportForm(EMPTY_IMPORT_FORM)
        }
    }, [importingSkill])

    const handleRefreshAll = React.useCallback(async () => {
        await Promise.all([
            loadSkills(),
            versionDialogSkill ? loadSkillVersions(versionDialogSkill.id) : Promise.resolve(),
        ])
    }, [loadSkillVersions, loadSkills, versionDialogSkill])

    const handleOpenVersions = React.useCallback((skill: SkillDefinitionItem) => {
        setVersionDialogSkill(skill)
        void loadSkillVersions(skill.id)
    }, [loadSkillVersions])

    const handleVersionDialogOpenChange = React.useCallback((open: boolean) => {
        if (!open) {
            setVersionDialogSkill(null)
            setSkillVersions([])
            setSkillVersionsError(null)
        }
    }, [])

    const handleImportSkill = React.useCallback(async () => {
        if (!workspaceId || importingSkill) {
            return
        }

        if (!importForm.skillMarkdown.trim()) {
            toast.error('请粘贴 SKILL.md 内容')
            return
        }

        try {
            parseOptionalJson(importForm.startnoowConfig)
        } catch (error) {
            toast.error(error instanceof Error ? `扩展配置不是合法 JSON：${error.message}` : '扩展配置不是合法 JSON')
            return
        }

        const files = [
            {
                path: 'SKILL.md',
                content: importForm.skillMarkdown,
            },
            ...(importForm.startnoowConfig.trim()
                ? [{
                    path: 'startnoow.json',
                    content: importForm.startnoowConfig,
                }]
                : []),
        ]

        setImportingSkill(true)
        try {
            await fetch('/api/ai/skills', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    slug: importForm.slug.trim() || undefined,
                    sourceType: 'USER',
                    version: importForm.version.trim() || '0.1.0',
                    publish: importForm.publish,
                    files,
                }),
            }).then((response) => readJsonResponse<SkillImportResponse>(response, '导入 Skill 失败'))

            toast.success(importForm.publish ? 'Skill 已导入并发布' : 'Skill 草稿已导入')
            setImportDialogOpen(false)
            setImportForm(EMPTY_IMPORT_FORM)
            await loadSkills()
        } catch (error) {
            console.error('Failed to import skill', error)
            toast.error(error instanceof Error ? error.message : '导入 Skill 失败')
        } finally {
            setImportingSkill(false)
        }
    }, [
        importForm.publish,
        importForm.skillMarkdown,
        importForm.slug,
        importForm.startnoowConfig,
        importForm.version,
        importingSkill,
        loadSkills,
        workspaceId,
    ])

    const handleArchiveSkill = React.useCallback(async (skill: SkillDefinitionItem) => {
        if (!skill.ownerUserId) {
            toast.error('系统 Skill 不能在这里归档')
            return
        }

        setArchivingSkillId(skill.id)
        try {
            const response = await fetch('/api/ai/skills/archive', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    targetType: 'SKILL_DEFINITION',
                    skillDefinitionId: skill.id,
                }),
            })
            await readJsonResponse(response, '归档 Skill 失败')
            toast.success('Skill 已归档')
            await handleRefreshAll()
        } catch (error) {
            console.error('Failed to archive skill', error)
            toast.error(error instanceof Error ? error.message : '归档 Skill 失败')
        } finally {
            setArchivingSkillId(null)
        }
    }, [handleRefreshAll])

    const handlePublishVersion = React.useCallback(async (version: SkillVersionItem) => {
        if (!versionDialogSkill) {
            return
        }

        setPublishingVersionId(version.id)
        try {
            const response = await fetch('/api/ai/skills/publish', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    versionId: version.id,
                }),
            })
            const payload = await readJsonResponse<SkillImportResponse>(response, '发布 Skill 版本失败')

            toast.success('Skill 版本已发布')
            setVersionDialogSkill(payload.skill)
            await Promise.all([
                loadSkills(),
                loadSkillVersions(versionDialogSkill.id),
            ])
        } catch (error) {
            console.error('Failed to publish skill version', error)
            toast.error(error instanceof Error ? error.message : '发布 Skill 版本失败')
        } finally {
            setPublishingVersionId(null)
        }
    }, [loadSkillVersions, loadSkills, versionDialogSkill])

    const handleArchiveVersion = React.useCallback(async (version: SkillVersionItem) => {
        if (!versionDialogSkill) {
            return
        }

        if (!versionDialogSkill.ownerUserId) {
            toast.error('系统 Skill 版本不能在这里归档')
            return
        }

        setArchivingVersionId(version.id)
        try {
            const response = await fetch('/api/ai/skills/archive', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    targetType: 'SKILL_VERSION',
                    skillVersionId: version.id,
                }),
            })
            const payload = await readJsonResponse<SkillArchiveResponse>(response, '归档 Skill 版本失败')

            toast.success('Skill 版本已归档')
            setVersionDialogSkill(payload.skill)
            await Promise.all([
                loadSkills(),
                loadSkillVersions(versionDialogSkill.id),
            ])
        } catch (error) {
            console.error('Failed to archive skill version', error)
            toast.error(error instanceof Error ? error.message : '归档 Skill 版本失败')
        } finally {
            setArchivingVersionId(null)
        }
    }, [loadSkillVersions, loadSkills, versionDialogSkill])

    if (!workspaceId) {
        return (
            <div className="rounded-lg border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                当前未选中团队，无法管理 Skill。
            </div>
        )
    }

    return (
        <>
            <div className="space-y-0 divide-y divide-border/40">
                <SettingsSectionRow
                    icon={<PackageOpen className="h-4 w-4 text-sky-600" />}
                    title="Skill 库"
                    description="AI 运行时会自动使用系统 Skill 和你自己的 Skill。Skill 不再绑定到某个智能成员。"
                    action={(
                        <div className="flex flex-wrap items-center gap-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => void handleRefreshAll()} disabled={skillsLoading}>
                                <RefreshCw className={cn('mr-2 h-4 w-4', skillsLoading ? 'animate-spin' : '')} />
                                刷新
                            </Button>
                            <Button type="button" size="sm" onClick={() => setImportDialogOpen(true)}>
                                <Upload className="mr-2 h-4 w-4" />
                                导入 Skill
                            </Button>
                        </div>
                    )}
                >
                    {skillsLoading ? (
                        <div className="flex items-center text-sm text-muted-foreground">
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            加载 Skill 中...
                        </div>
                    ) : skillsError ? (
                        <PanelErrorCallout
                            title="Skill 列表读取失败"
                            message={skillsError}
                            onRetry={() => void loadSkills()}
                        />
                    ) : (
                        <div className="space-y-5">
                            <div className="flex flex-wrap gap-2">
                                <Badge variant="secondary">{publishedSkillCount} 个已发布</Badge>
                                <Badge variant="secondary">{systemSkills.length} 个系统 Skill</Badge>
                                <Badge variant="secondary">{userSkills.length} 个我的 Skill</Badge>
                                {skills.some((skill) => skill.status === 'ARCHIVED') ? (
                                    <Badge variant="outline">{skills.filter((skill) => skill.status === 'ARCHIVED').length} 个已归档</Badge>
                                ) : null}
                            </div>

                            <SkillLibraryList
                                title="我的 Skill"
                                emptyText="还没有导入自己的 Skill。"
                                skills={userSkills}
                                onOpenVersions={handleOpenVersions}
                                onArchiveSkill={handleArchiveSkill}
                                archivingSkillId={archivingSkillId}
                            />
                            <SkillLibraryList
                                title="系统 Skill"
                                emptyText="还没有可用的系统 Skill。"
                                skills={systemSkills}
                                onOpenVersions={handleOpenVersions}
                                onArchiveSkill={handleArchiveSkill}
                                archivingSkillId={archivingSkillId}
                            />
                        </div>
                    )}
                </SettingsSectionRow>

                <SettingsSectionRow
                    icon={<ShieldCheck className="h-4 w-4 text-amber-600" />}
                    title="当前范围"
                    description="新运行会冻结实际解析到的 Skill 版本快照，用于审计和重放。"
                >
                    <div className="flex flex-wrap gap-2">
                        <Badge variant="secondary">{workspaceName}</Badge>
                        <Badge variant="outline" className="gap-1">
                            <UserRound className="h-3.5 w-3.5" />
                            仅管理我的 Skill
                        </Badge>
                        <Badge variant="outline">系统 Skill 只读</Badge>
                    </div>
                </SettingsSectionRow>
            </div>

            <Dialog open={importDialogOpen} onOpenChange={handleImportDialogOpenChange}>
                <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>导入 Skill</DialogTitle>
                        <DialogDescription>
                            粘贴标准 SKILL.md 内容。导入后归属于你本人，AI 运行时会按需选择使用。
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 py-1">
                        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_160px]">
                            <div className="grid gap-2">
                                <Label htmlFor="skill-import-slug">标识</Label>
                                <Input
                                    id="skill-import-slug"
                                    value={importForm.slug}
                                    onChange={(event) => updateImportForm('slug', event.target.value)}
                                    placeholder="留空则根据名称生成"
                                />
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="skill-import-version">版本</Label>
                                <Input
                                    id="skill-import-version"
                                    value={importForm.version}
                                    onChange={(event) => updateImportForm('version', event.target.value)}
                                    placeholder="0.1.0"
                                />
                            </div>
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="skill-import-markdown" className="flex items-center gap-2">
                                <FileText className="h-4 w-4 text-muted-foreground" />
                                SKILL.md
                            </Label>
                            <Textarea
                                id="skill-import-markdown"
                                value={importForm.skillMarkdown}
                                onChange={(event) => updateImportForm('skillMarkdown', event.target.value)}
                                placeholder={'---\nname: example-skill\ndescription: 描述这个 Skill 的用途\n---\n\n# 使用说明\n'}
                                rows={12}
                                className="font-mono text-xs leading-5"
                            />
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="skill-import-config">扩展配置 JSON</Label>
                            <Textarea
                                id="skill-import-config"
                                value={importForm.startnoowConfig}
                                onChange={(event) => updateImportForm('startnoowConfig', event.target.value)}
                                placeholder="{}"
                                rows={5}
                                className="font-mono text-xs leading-5"
                            />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/20 px-4 py-3">
                            <div className="space-y-1">
                                <Label className="text-sm font-medium">导入后发布</Label>
                                <p className="text-xs text-muted-foreground">关闭后保存为草稿，发布前不会进入运行时 Skill 库。</p>
                            </div>
                            <Switch
                                checked={importForm.publish}
                                onCheckedChange={(checked) => updateImportForm('publish', checked)}
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleImportDialogOpenChange(false)}
                            disabled={importingSkill}
                        >
                            取消
                        </Button>
                        <Button type="button" onClick={() => void handleImportSkill()} disabled={importingSkill}>
                            {importingSkill ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    导入中...
                                </>
                            ) : (
                                <>
                                    <Upload className="mr-2 h-4 w-4" />
                                    导入
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={Boolean(versionDialogSkill)} onOpenChange={handleVersionDialogOpenChange}>
                <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>Skill 版本</DialogTitle>
                        <DialogDescription>
                            {versionDialogSkill?.name ?? '当前 Skill'} 的版本状态与发布记录。
                        </DialogDescription>
                    </DialogHeader>

                    {skillVersionsLoading ? (
                        <div className="flex items-center py-6 text-sm text-muted-foreground">
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            加载版本中...
                        </div>
                    ) : skillVersionsError ? (
                        <PanelErrorCallout
                            title="Skill 版本读取失败"
                            message={skillVersionsError}
                            onRetry={() => versionDialogSkill && void loadSkillVersions(versionDialogSkill.id)}
                        />
                    ) : skillVersions.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border/60 bg-muted/30 px-5 py-7 text-sm leading-6 text-muted-foreground">
                            还没有版本记录。
                        </div>
                    ) : (
                        <div className="overflow-hidden rounded-lg border border-border/60 bg-background">
                            <div className="divide-y divide-border/50">
                                {skillVersions.map((version) => {
                                    const isLatest = versionDialogSkill?.latestPublishedVersionId === version.id
                                    const busy = publishingVersionId === version.id || archivingVersionId === version.id
                                    const canManageVersion = Boolean(versionDialogSkill?.ownerUserId)

                                    return (
                                        <div key={version.id} className={cn(
                                            'flex flex-col gap-4 px-4 py-4 lg:flex-row lg:items-start lg:justify-between',
                                            version.status === 'ARCHIVED' ? 'bg-muted/20 opacity-75' : ''
                                        )}>
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <div className="text-sm font-medium text-foreground">v{version.version}</div>
                                                    <Badge variant={getVersionStatusVariant(version.status)}>
                                                        {describeVersionStatus(version.status)}
                                                    </Badge>
                                                    {isLatest ? (
                                                        <Badge variant="secondary">当前发布版</Badge>
                                                    ) : null}
                                                    {version.startnoowConfig ? (
                                                        <Badge variant="outline">含扩展配置</Badge>
                                                    ) : null}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                                    <span>创建：{formatDateTime(version.createdAt)}</span>
                                                    <span>发布：{formatDateTime(version.publishedAt)}</span>
                                                    <span className="font-mono">{version.contentHash.slice(0, 12)}</span>
                                                </div>
                                            </div>

                                            {canManageVersion ? (
                                                <div className="flex shrink-0 flex-wrap gap-2">
                                                    {version.status === 'DRAFT' ? (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => void handlePublishVersion(version)}
                                                            disabled={busy}
                                                        >
                                                            {publishingVersionId === version.id ? (
                                                                <>
                                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                    发布中...
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Send className="mr-2 h-4 w-4" />
                                                                    发布
                                                                </>
                                                            )}
                                                        </Button>
                                                    ) : null}
                                                    {version.status !== 'ARCHIVED' ? (
                                                        <ConfirmPopover
                                                            title="归档版本"
                                                            description="归档后，新运行不会再加载该版本。历史运行仍保留当时的版本快照。"
                                                            confirmText="确认归档"
                                                            onConfirm={() => handleArchiveVersion(version)}
                                                            disabled={busy}
                                                        >
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={busy}
                                                            >
                                                                {archivingVersionId === version.id ? (
                                                                    <>
                                                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                                        归档中...
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <Archive className="mr-2 h-4 w-4" />
                                                                        归档
                                                                    </>
                                                                )}
                                                            </Button>
                                                        </ConfirmPopover>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => versionDialogSkill && void loadSkillVersions(versionDialogSkill.id)}
                            disabled={skillVersionsLoading}
                        >
                            <RefreshCw className={cn('mr-2 h-4 w-4', skillVersionsLoading ? 'animate-spin' : '')} />
                            刷新
                        </Button>
                        <Button type="button" onClick={() => handleVersionDialogOpenChange(false)}>
                            完成
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
