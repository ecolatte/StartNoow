'use client'

import * as React from 'react'
import {
    FileText,
    FileSignature,
    FolderPlus,
    FolderClosed,
    FolderOpen,
    ChevronRight,
    ChevronDown,
    Plus,
    MoreHorizontal,
    Trash2,
    Pencil,
    Loader2,
    GripVertical,
    FolderInput,
    FolderOutput,
    Check,
    X,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuShortcut,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { Badge } from '@/components/ui/badge'
import {
    createPersonalFolder,
    renamePersonalFolder,
    deletePersonalFolder,
    moveDocToPersonalFolder,
    getAllDocsWithProjects,
    getProjectsForDocFilter,
    type PersonalFolderItem,
    type PersonalDocItem,
    type ProjectDocGroup,
    type ProjectDocItem,
    type DocContext,
    type AllDocsData,
    type DocFilterValues,
} from '@/app/actions/doc-folder'
import { createDoc, renameDoc, deleteDoc } from '@/app/actions/doc'
import { useUIStore } from '@/stores/ui-store'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { DocFilter } from '@/components/docs/doc-filter'
import { eventBus } from '@/lib/realtime/event-bus'
import { RealtimeEventType } from '@/lib/realtime/types'
import { ShortcutKeycap } from '@/components/ui/shortcut-keycap'

// 日期格式化辅助函数
function formatDate(date: Date): string {
    const d = new Date(date)
    const now = new Date()
    const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24))

    if (diffDays === 0) return '今天'
    if (diffDays === 1) return '昨天'
    if (diffDays < 7) return `${diffDays}天前`

    const month = d.getMonth() + 1
    const day = d.getDate()
    const year = d.getFullYear()
    const currentYear = now.getFullYear()

    if (year === currentYear) {
        return `${month}月${day}日`
    }
    return `${year}/${month}/${day}`
}

function getDraggedDocId(dataTransfer: DataTransfer): string {
    return dataTransfer.getData('text/plain') || dataTransfer.getData('docId')
}

interface DocsExplorerProps {
    workspaceId: string
    onDocClick: (docId: string, title?: string, folderId?: string, folderName?: string, isNew?: boolean) => void
    /** 初始要展开的文件夹 ID（可选） */
    initialExpandFolder?: string
}

type DocsTab = 'mine' | 'project'

function DeleteMenuItem({ onDelete }: { onDelete: () => Promise<void> }) {
    const [open, setOpen] = React.useState(false)
    const [loading, setLoading] = React.useState(false)

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <div
                    className="relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 text-destructive focus:text-destructive"
                    onClick={(e) => {
                        e.stopPropagation()
                        setOpen(true)
                    }}
                >
                    <Trash2 className="mr-2 h-4 w-4" />
                    删除
                </div>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" side="left" align="start" onClick={(e) => e.stopPropagation()}>
                <div className="flex flex-col gap-2">
                    <p className="text-xs font-medium text-muted-foreground px-1">确认删除？</p>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={(e) => {
                                e.stopPropagation()
                                setOpen(false)
                            }}
                        >
                            取消
                        </Button>
                        <Button
                            variant="destructive"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={async (e) => {
                                e.stopPropagation()
                                setLoading(true)
                                await onDelete()
                                setLoading(false)
                                setOpen(false)
                            }}
                            disabled={loading}
                        >
                            {loading ? '删除中...' : '确认'}
                        </Button>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    )
}

export function DocsExplorer({ workspaceId, onDocClick, initialExpandFolder }: DocsExplorerProps) {
    const currentContext = useUIStore((state) => state.currentContext)
    const setPageTab = useUIStore((state) => state.setPageTab)
    const getPageTab = useUIStore((state) => state.getPageTab)
    const [allDocs, setAllDocs] = React.useState<AllDocsData | null>(null)
    const [projects, setProjects] = React.useState<{ id: string; name: string; color?: string | null }[]>([])
    const [filters, setFilters] = React.useState<DocFilterValues>({})
    const [loading, setLoading] = React.useState(true)
    const [activeTab, setActiveTab] = React.useState<DocsTab>(() => getPageTab('docs', 'mine') as DocsTab)
    const [expandedFolders, setExpandedFolders] = React.useState<Set<string>>(() => {
        // 如果有初始要展开的文件夹，默认展开它
        return initialExpandFolder ? new Set([initialExpandFolder]) : new Set()
    })
    const [collapsedProjectGroups, setCollapsedProjectGroups] = React.useState<Set<string>>(new Set())
    const [isCreatingFolder, setIsCreatingFolder] = React.useState(false)
    const [newFolderName, setNewFolderName] = React.useState('')
    const [isSubmitting, setIsSubmitting] = React.useState(false)
    const [createMenuOpen, setCreateMenuOpen] = React.useState(false)
    const [pendingRenameFolderId, setPendingRenameFolderId] = React.useState<string | null>(null)
    const newFolderInputRef = React.useRef<HTMLInputElement>(null)
    const preventCreateMenuAutoFocusRef = React.useRef(false)
    const workspaceIdRef = React.useRef(workspaceId)
    const createShortcutStateRef = React.useRef<{ active: boolean; resetTimer: number | null }>({
        active: false,
        resetTimer: null,
    })

    React.useEffect(() => {
        workspaceIdRef.current = workspaceId
        setAllDocs(null)
        setProjects([])
        setLoading(true)
    }, [workspaceId])

    const clearCreateShortcutState = React.useCallback(() => {
        if (createShortcutStateRef.current.resetTimer) {
            window.clearTimeout(createShortcutStateRef.current.resetTimer)
        }

        createShortcutStateRef.current = {
            active: false,
            resetTimer: null,
        }
    }, [])

    const handleTabChange = React.useCallback((tab: DocsTab) => {
        setActiveTab(tab)
        setPageTab('docs', tab)
    }, [setPageTab])

    const handleCreateMenuOpenChange = React.useCallback((open: boolean) => {
        setCreateMenuOpen(open)

        if (!open) {
            clearCreateShortcutState()
        }
    }, [clearCreateShortcutState])

    useOperationScope({
        workspaceId,
        surface: 'docs',
        subView: activeTab === 'project'
            ? 'project'
            : currentContext.type === 'PERSONAL'
                ? 'personal'
                : 'team',
        rootEntity: {
            type: 'workspace',
            id: workspaceId,
        },
        surfaceState: {
            activeTab,
            initialExpandFolder: initialExpandFolder || undefined,
            projectFilters: filters.projectId,
            datePreset: filters.datePreset,
        },
    })

    // 加载文档数据（包含项目文档）
    const loadDocs = React.useCallback(async () => {
        const requestedWorkspaceId = workspaceId
        setLoading(true)
        try {
            const docContext: DocContext = currentContext.type === 'PERSONAL'
                ? { type: 'PERSONAL', workspaceId: requestedWorkspaceId }
                : { type: 'TEAM', workspaceId: requestedWorkspaceId }

            // 并行加载文档和项目列表
            const [docsResult, projectsResult] = await Promise.all([
                getAllDocsWithProjects(docContext, filters),
                getProjectsForDocFilter(requestedWorkspaceId),
            ])

            if (workspaceIdRef.current !== requestedWorkspaceId) {
                return
            }

            if (docsResult.success && docsResult.data) {
                setAllDocs(docsResult.data)
            }
            if (projectsResult.success && projectsResult.data) {
                setProjects(projectsResult.data)
            }
        } catch (error) {
            console.error('Failed to load docs:', error)
        } finally {
            if (workspaceIdRef.current === requestedWorkspaceId) {
                setLoading(false)
            }
        }
    }, [workspaceId, currentContext.type, filters])

    React.useEffect(() => {
        loadDocs()
    }, [loadDocs])

    React.useEffect(() => {
        if (!initialExpandFolder) {
            return
        }

        handleTabChange('mine')
    }, [handleTabChange, initialExpandFolder])

    // 监听刷新事件
    React.useEffect(() => {
        const handleRefresh = () => {
            loadDocs()
        }
        window.addEventListener('explorer-refresh', handleRefresh)
        return () => window.removeEventListener('explorer-refresh', handleRefresh)
    }, [loadDocs])

    // 订阅文档相关的实时事件，实现局部刷新
    React.useEffect(() => {
        const unsubscribe = eventBus.subscribeMultiple(
            [
                RealtimeEventType.DOC_CREATED,
                RealtimeEventType.DOC_UPDATED,
                RealtimeEventType.DOC_DELETED,
            ],
            () => {
                // 静默刷新文档列表，不显示提示
                loadDocs()
            },
            { ignoreSelf: true }
        )

        return () => unsubscribe()
    }, [loadDocs])

    // 折叠/展开文件夹
    const toggleFolder = (folderId: string) => {
        setExpandedFolders(prev => {
            const next = new Set(prev)
            if (next.has(folderId)) {
                next.delete(folderId)
            } else {
                next.add(folderId)
            }
            return next
        })
    }

    const toggleProjectGroup = React.useCallback((groupId: string) => {
        setCollapsedProjectGroups(prev => {
            const next = new Set(prev)
            if (next.has(groupId)) {
                next.delete(groupId)
            } else {
                next.add(groupId)
            }
            return next
        })
    }, [])

    const mineFolders = allDocs?.folders || []
    const mineRootDocuments = allDocs?.rootDocuments || []
    const projectGroups = allDocs?.projectGroups || []
    const hasMineDocs = mineFolders.length > 0 || mineRootDocuments.length > 0
    const hasProjectDocs = projectGroups.some(group => group.documents.length > 0)

    // 创建文件夹
    const handleCreateFolder = React.useCallback(() => {
        preventCreateMenuAutoFocusRef.current = true
        setIsCreatingFolder(true)
        setNewFolderName('新建文件夹')
        setTimeout(() => {
            newFolderInputRef.current?.focus()
            newFolderInputRef.current?.select()
        }, 50)
    }, [])

    const openCreateFolderInput = React.useCallback(() => {
        if (activeTab !== 'mine') {
            handleTabChange('mine')
        }
        handleCreateFolder()
    }, [activeTab, handleCreateFolder, handleTabChange])

    const handleCreateFolderByShortcut = React.useCallback(async () => {
        if (isSubmitting) {
            return
        }

        if (activeTab !== 'mine') {
            handleTabChange('mine')
        }

        setIsSubmitting(true)

        try {
            const docContext: DocContext = currentContext.type === 'PERSONAL'
                ? { type: 'PERSONAL', workspaceId }
                : { type: 'TEAM', workspaceId }

            let createdFolderId: string | null = null

            for (let index = 1; index <= 20; index++) {
                const name = index === 1 ? '新建文件夹' : `新建文件夹 ${index}`
                const result = await createPersonalFolder(name, docContext)

                if (result.success && result.data?.id) {
                    createdFolderId = result.data.id
                    break
                }

                if (result.error !== '文件夹名称已存在') {
                    toast.error(result.error || '创建文件夹失败')
                    return
                }
            }

            if (!createdFolderId) {
                toast.error('无法创建文件夹，请稍后重试')
                return
            }

            await loadDocs()
            setPendingRenameFolderId(createdFolderId)
        } catch (error) {
            console.error('[DocsExplorer] Create folder by shortcut error:', error)
            toast.error('创建文件夹失败')
        } finally {
            setIsSubmitting(false)
        }
    }, [activeTab, currentContext.type, handleTabChange, isSubmitting, loadDocs, workspaceId])

    const handleConfirmCreateFolder = async () => {
        const name = newFolderName.trim()
        // 如果名称为空或正在提交中，不处理
        if (!name || isSubmitting) {
            if (!name && !isSubmitting) {
                setIsCreatingFolder(false)
            }
            return
        }

        setIsSubmitting(true)
        try {
            // 构建上下文
            const docContext: DocContext = currentContext.type === 'PERSONAL'
                ? { type: 'PERSONAL', workspaceId }
                : { type: 'TEAM', workspaceId }

            const result = await createPersonalFolder(name, docContext)

            if (result.success) {
                await loadDocs()
                // 成功后关闭输入框
                setIsCreatingFolder(false)
                setNewFolderName('')
            } else {
                // 失败时显示错误并关闭输入框
                console.error('[DocsExplorer] Create folder failed:', result.error)
                toast.error(result.error || '创建文件夹失败')
                setIsCreatingFolder(false)
                setNewFolderName('')
            }
        } catch (error) {
            console.error('[DocsExplorer] Create folder error:', error)
            toast.error('创建文件夹失败')
            setIsCreatingFolder(false)
            setNewFolderName('')
        } finally {
            setIsSubmitting(false)
        }
    }

    // 新建文档
    const handleCreateDoc = React.useCallback(async (folderId?: string, docType?: 'GENERAL' | 'CONTRACT') => {
        // 新建文档时不设置标题，让用户在文档编辑器中输入
        const title = ''
        const result = await createDoc(title, undefined, undefined, folderId, docType, workspaceId)
        if (result.success && result.data) {
            await loadDocs()
            // 文档已在服务器创建，不传递 isNew=true，让编辑器加载已存在的文档
            onDocClick(result.data.id, result.data.title, folderId, undefined, false)
        }
    }, [loadDocs, onDocClick, workspaceId])

    React.useEffect(() => {
        const resetCreateShortcutState = () => {
            setCreateMenuOpen(false)
            clearCreateShortcutState()
        }

        const armCreateShortcutState = () => {
            if (createShortcutStateRef.current.resetTimer) {
                window.clearTimeout(createShortcutStateRef.current.resetTimer)
            }

            setCreateMenuOpen(true)
            createShortcutStateRef.current = {
                active: true,
                resetTimer: window.setTimeout(() => {
                    setCreateMenuOpen(false)
                    clearCreateShortcutState()
                }, 1200),
            }
        }

        const isTypingTarget = (target: EventTarget | null) => {
            if (!(target instanceof HTMLElement)) {
                return false
            }

            return target.isContentEditable ||
                target instanceof HTMLInputElement ||
                target instanceof HTMLTextAreaElement ||
                target.closest('[contenteditable="true"]') !== null
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat) {
                return
            }

            if (document.querySelector('[role="dialog"]') || isTypingTarget(event.target)) {
                resetCreateShortcutState()
                return
            }

            const key = event.key.toLowerCase()

            if (createShortcutStateRef.current.active) {
                if (key === 'd') {
                    event.preventDefault()
                    resetCreateShortcutState()
                    void handleCreateDoc(undefined, 'GENERAL')
                    return
                }

                if (key === 'c') {
                    event.preventDefault()
                    resetCreateShortcutState()
                    void handleCreateDoc(undefined, 'CONTRACT')
                    return
                }

                if (key === 'f') {
                    event.preventDefault()
                    resetCreateShortcutState()
                    void handleCreateFolderByShortcut()
                    return
                }

                resetCreateShortcutState()
            }

            if (key === 'c') {
                event.preventDefault()
                armCreateShortcutState()
            }
        }

        window.addEventListener('keydown', handleKeyDown)

        return () => {
            window.removeEventListener('keydown', handleKeyDown)
            resetCreateShortcutState()
        }
    }, [clearCreateShortcutState, handleCreateFolderByShortcut, handleCreateDoc])

    // 重命名文件夹
    const handleRenameFolder = async (folderId: string, newName: string) => {
        const result = await renamePersonalFolder(folderId, newName)
        if (result.success) {
            await loadDocs()
        } else {
            toast.error(result.error || '重命名文件夹失败')
        }
    }

    // 删除文件夹
    const handleDeleteFolder = async (folderId: string) => {
        const result = await deletePersonalFolder(folderId)
        if (result.success) {
            await loadDocs()
        } else {
            toast.error(result.error || '删除文件夹失败')
        }
    }

    // 重命名文档
    const handleRenameDoc = async (docId: string, newTitle: string) => {
        const result = await renameDoc(docId, newTitle)
        if (result.success) {
            await loadDocs()
        } else {
            toast.error(result.error || '重命名文档失败')
        }
    }

    // 删除文档
    const handleDeleteDoc = async (docId: string) => {
        const result = await deleteDoc(docId)
        if (result.success) {
            await loadDocs()
        } else {
            toast.error(result.error || '删除文档失败')
        }
    }

    // 移动文档到文件夹
    const handleMoveDoc = async (docId: string, folderId: string | null) => {
        const result = await moveDocToPersonalFolder(docId, folderId)
        if (result.success) {
            await loadDocs()
        } else {
            toast.error(result.error || '移动文档失败')
        }
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        )
    }

    return (
        <div className="flex flex-col h-full">
            {/* Header */}
            <div className="flex h-10 items-center justify-between pl-9 pr-7 border-b border-border/40 bg-background">
                <div className="flex min-w-0 items-center gap-4">
                    <h1 className="text-sm font-normal text-foreground">文档</h1>
                    <Tabs value={activeTab} onValueChange={(value) => handleTabChange(value as DocsTab)}>
                        <TabsList>
                            <TabsTrigger value="mine">
                                我的
                            </TabsTrigger>
                            <TabsTrigger value="project">
                                项目
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>
                </div>
                <div className="flex items-center gap-2">
                    <DropdownMenu open={createMenuOpen} onOpenChange={handleCreateMenuOpenChange}>
                        <DropdownMenuTrigger asChild>
                            <Button size="sm" className="h-7 px-3 text-xs font-normal">
                                <Plus className="h-3.5 w-3.5 mr-1" />
                                新建
                                <ShortcutKeycap
                                    shortcut="C"
                                    className="ml-1.5 h-4 border-white/20 bg-white/10 px-1 text-[9px] text-current opacity-80"
                                />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            align="end"
                            onCloseAutoFocus={(event) => {
                                if (preventCreateMenuAutoFocusRef.current) {
                                    event.preventDefault()
                                    preventCreateMenuAutoFocusRef.current = false
                                }
                            }}
                        >
                            <DropdownMenuItem onClick={() => handleCreateDoc(undefined, 'GENERAL')}>
                                <FileText className="mr-2 h-4 w-4" />
                                新建文档
                                <DropdownMenuShortcut>C+D</DropdownMenuShortcut>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleCreateDoc(undefined, 'CONTRACT')}>
                                <FileSignature className="mr-2 h-4 w-4" />
                                新建合同
                                <DropdownMenuShortcut>C+C</DropdownMenuShortcut>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={openCreateFolderInput}>
                                <FolderPlus className="mr-2 h-4 w-4" />
                                新建文件夹
                                <DropdownMenuShortcut>C+F</DropdownMenuShortcut>
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                    <div className="w-px h-4 bg-border/60 mx-1" />
                    <DocFilter
                        filters={filters}
                        onFiltersChange={setFilters}
                        projects={projects}
                    />
                </div>
            </div>

            {/* Content */}
            <ScrollArea className="flex-1">
                <div className="p-4 space-y-0.5">
                    {activeTab === 'mine' ? (
                        <>
                            {mineFolders.map((folder: PersonalFolderItem) => (
                                <FolderNode
                                    key={folder.id}
                                    folder={folder}
                                    isExpanded={expandedFolders.has(folder.id)}
                                    onToggle={() => toggleFolder(folder.id)}
                                    onDocClick={onDocClick}
                                    onCreateDoc={(docType) => handleCreateDoc(folder.id, docType)}
                                    onRename={(newName) => handleRenameFolder(folder.id, newName)}
                                    onDelete={() => handleDeleteFolder(folder.id)}
                                    onRenameDoc={handleRenameDoc}
                                    onDeleteDoc={handleDeleteDoc}
                                    onMoveDoc={handleMoveDoc}
                                    allFolders={mineFolders}
                                    shouldStartRename={pendingRenameFolderId === folder.id}
                                    onRenameStartConsumed={() => setPendingRenameFolderId(current => current === folder.id ? null : current)}
                                />
                            ))}

                            {isCreatingFolder && (
                                <div className="flex items-center gap-2 py-2 px-2 rounded-md bg-accent/50">
                                    <FolderClosed className="h-4 w-4 text-muted-foreground shrink-0" />
                                    <Input
                                        ref={newFolderInputRef}
                                        value={newFolderName}
                                        onChange={(e) => setNewFolderName(e.target.value)}
                                        placeholder="输入文件夹名称"
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault()
                                                handleConfirmCreateFolder()
                                            } else if (e.key === 'Escape') {
                                                setIsCreatingFolder(false)
                                                setNewFolderName('')
                                            }
                                        }}
                                        onBlur={() => {
                                            if (!isSubmitting && !newFolderName.trim()) {
                                                setIsCreatingFolder(false)
                                            }
                                        }}
                                        className="h-7 text-sm flex-1"
                                        disabled={isSubmitting}
                                    />
                                    <div className="flex items-center gap-1 shrink-0">
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7 text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-950"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                handleConfirmCreateFolder()
                                            }}
                                            disabled={isSubmitting || !newFolderName.trim()}
                                        >
                                            {isSubmitting ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                <Check className="h-4 w-4" />
                                            )}
                                        </Button>
                                        <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                            onClick={(e) => {
                                                e.stopPropagation()
                                                setIsCreatingFolder(false)
                                                setNewFolderName('')
                                            }}
                                            disabled={isSubmitting}
                                        >
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            )}

                            <div
                                onDragOver={(e) => {
                                    e.preventDefault()
                                    e.currentTarget.classList.add('bg-accent/20')
                                }}
                                onDragLeave={(e) => {
                                    e.currentTarget.classList.remove('bg-accent/20')
                                }}
                                onDrop={async (e) => {
                                    e.preventDefault()
                                    e.currentTarget.classList.remove('bg-accent/20')
                                    const docId = getDraggedDocId(e.dataTransfer)
                                    if (docId) {
                                        await handleMoveDoc(docId, null)
                                    }
                                }}
                                className="transition-colors rounded-md pl-3"
                            >
                                {mineRootDocuments.map((doc: PersonalDocItem) => (
                                    <DocNode
                                        key={doc.id}
                                        doc={doc}
                                        onClick={() => onDocClick(doc.id, doc.title, undefined, undefined)}
                                        onRename={(newName) => handleRenameDoc(doc.id, newName)}
                                        onDelete={() => handleDeleteDoc(doc.id)}
                                        folders={mineFolders}
                                        onMoveToFolder={(folderId) => handleMoveDoc(doc.id, folderId)}
                                        onDropDocToCurrentFolder={(draggedDocId) => handleMoveDoc(draggedDocId, null)}
                                    />
                                ))}
                            </div>

                            {!hasMineDocs && !isCreatingFolder && (
                                <div
                                    className="h-12 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg flex flex-row items-center justify-center gap-2 text-muted-foreground hover:bg-accent/50 cursor-pointer transition-all"
                                    onClick={() => handleCreateDoc()}
                                >
                                    <FileText className="w-4 h-4" />
                                    <span className="text-sm">点击新建第一篇文档</span>
                                </div>
                            )}
                        </>
                    ) : (
                        <>
                            {projectGroups.map((group: ProjectDocGroup) => {
                                const isCollapsed = collapsedProjectGroups.has(group.id)
                                return (
                                    <div key={group.id}>
                                        <div
                                            className="flex h-7 items-center gap-2 px-2 bg-muted/30 mt-2 first:mt-0 cursor-pointer hover:bg-muted/50 transition-colors select-none group/header"
                                            onClick={() => toggleProjectGroup(group.id)}
                                        >
                                            <div className="p-1 rounded-sm hover:bg-muted-foreground/10 text-muted-foreground/50 group-hover/header:text-muted-foreground transition-colors">
                                                <ChevronDown className={cn('w-3.5 h-3.5 transition-transform duration-200', isCollapsed && '-rotate-90')} />
                                            </div>
                                            <span
                                                className="w-2 h-2 rounded-full shrink-0"
                                                style={{ backgroundColor: group.color || '#6366F1' }}
                                            />
                                            <h3 className="text-xs font-medium text-muted-foreground">{group.name}</h3>
                                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px] text-muted-foreground/70 font-normal min-w-5 justify-center bg-transparent border-0">
                                                {group.documents.length}
                                            </Badge>
                                        </div>

                                        <div className={cn(
                                            'transition-all duration-200 ease-in-out overflow-hidden',
                                            isCollapsed ? 'max-h-0 opacity-0' : 'max-h-[5000px] opacity-100'
                                        )}>
                                            {group.documents.map((doc) => (
                                                <ProjectDocNode
                                                    key={doc.id}
                                                    doc={doc}
                                                    onClick={() => onDocClick(doc.id, doc.title, undefined, undefined)}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                )
                            })}

                            {!hasProjectDocs && (
                                <div className="h-12 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                                    <FileText className="w-4 h-4" />
                                    <span>暂无可见的项目文档</span>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </ScrollArea>
        </div>
    )
}

// 文件夹节点组件
function FolderNode({
    folder,
    isExpanded,
    onToggle,
    onDocClick,
    onCreateDoc,
    onRename,
    onDelete,
    onRenameDoc,
    onDeleteDoc,
    onMoveDoc,
    allFolders,
    shouldStartRename,
    onRenameStartConsumed,
}: {
    folder: PersonalFolderItem
    isExpanded: boolean
    onToggle: () => void
    onDocClick: (docId: string, title?: string, folderId?: string, folderName?: string) => void
    onCreateDoc: (docType?: 'GENERAL' | 'CONTRACT') => void
    onRename: (newName: string) => Promise<void>
    onDelete: () => Promise<void>
    onRenameDoc: (docId: string, newTitle: string) => Promise<void>
    onDeleteDoc: (docId: string) => Promise<void>
    onMoveDoc: (docId: string, folderId: string | null) => Promise<void>
    allFolders: PersonalFolderItem[]
    shouldStartRename?: boolean
    onRenameStartConsumed?: () => void
}) {
    const [isRenaming, setIsRenaming] = React.useState(false)
    const [renameValue, setRenameValue] = React.useState('')
    const [isDragOver, setIsDragOver] = React.useState(false)
    const renameInputRef = React.useRef<HTMLInputElement>(null)
    const preventMenuAutoFocusRef = React.useRef(false)

    const handleToggle = React.useCallback((e?: React.SyntheticEvent) => {
        e?.stopPropagation()

        if (isRenaming) {
            return
        }

        onToggle()
    }, [isRenaming, onToggle])

    const handleStartRename = React.useCallback(() => {
        preventMenuAutoFocusRef.current = true
        setRenameValue(folder.name)
        setIsRenaming(true)
        setTimeout(() => {
            renameInputRef.current?.focus()
            renameInputRef.current?.select()
        }, 50)
    }, [folder.name])

    React.useEffect(() => {
        if (!shouldStartRename) {
            return
        }

        handleStartRename()
        onRenameStartConsumed?.()
    }, [handleStartRename, onRenameStartConsumed, shouldStartRename])

    const handleConfirmRename = async () => {
        const trimmed = renameValue.trim()
        if (trimmed && trimmed !== folder.name) {
            await onRename(trimmed)
        }
        setIsRenaming(false)
    }

    // 拖放处理
    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setIsDragOver(true)
    }

    const handleDragLeave = () => {
        setIsDragOver(false)
    }

    const handleDrop = async (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        setIsDragOver(false)
        const docId = getDraggedDocId(e.dataTransfer)
        if (docId) {
            await onMoveDoc(docId, folder.id)
        }
    }

    return (
        <div>
            <div
                className={cn(
                    "flex items-center py-2 px-2 rounded-md hover:bg-accent/50 group transition-all cursor-pointer",
                    isDragOver && "bg-primary/10 ring-2 ring-primary ring-inset"
                )}
                onClick={handleToggle}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
            >
                <button
                    onClick={handleToggle}
                    className="shrink-0 p-0.5 hover:bg-accent rounded"
                >
                    {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                </button>
                {isExpanded ? (
                    <FolderOpen className="h-4 w-4 text-muted-foreground mx-2 shrink-0" />
                ) : (
                    <FolderClosed className="h-4 w-4 text-muted-foreground mx-2 shrink-0" />
                )}
                {isRenaming ? (
                    <Input
                        ref={renameInputRef}
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                            e.stopPropagation()
                            if (e.key === 'Enter') handleConfirmRename()
                            if (e.key === 'Escape') setIsRenaming(false)
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={handleConfirmRename}
                        className="h-6 text-sm flex-1"
                    />
                ) : (
                    <span className="text-sm flex-1 truncate">{folder.name}</span>
                )}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 opacity-0 group-hover:opacity-100"
                        >
                            <MoreHorizontal className="h-4 w-4" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        onCloseAutoFocus={(event) => {
                            if (preventMenuAutoFocusRef.current) {
                                event.preventDefault()
                                preventMenuAutoFocusRef.current = false
                            }
                        }}
                    >
                        <DropdownMenuItem onClick={() => onCreateDoc('GENERAL')}>
                            <FileText className="mr-2 h-4 w-4" />
                            新建文档
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onCreateDoc('CONTRACT')}>
                            <FileSignature className="mr-2 h-4 w-4" />
                            新建合同
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={handleStartRename}>
                            <Pencil className="mr-2 h-4 w-4" />
                            重命名
                        </DropdownMenuItem>
                        <DeleteMenuItem onDelete={onDelete} />
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            {isExpanded && (
                <div
                    className={cn(
                        "ml-6 min-h-8 space-y-0.5 rounded-md transition-all",
                        isDragOver && "bg-primary/5 ring-1 ring-primary/30 ring-inset"
                    )}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                >
                    {folder.documents.map(doc => (
                        <DocNode
                            key={doc.id}
                            doc={doc}
                            onClick={() => onDocClick(doc.id, doc.title, folder.id, folder.name)}
                            onRename={(newName) => onRenameDoc(doc.id, newName)}
                            onDelete={() => onDeleteDoc(doc.id)}
                            folders={allFolders.filter(f => f.id !== folder.id)}
                            onMoveToFolder={(folderId) => onMoveDoc(doc.id, folderId)}
                            onDropDocToCurrentFolder={(draggedDocId) => onMoveDoc(draggedDocId, folder.id)}
                        />
                    ))}
                    {folder.documents.length === 0 && (
                        <div className="text-xs text-muted-foreground py-2 px-2">
                            文件夹为空
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}

function ProjectDocNode({
    doc,
    onClick,
}: {
    doc: ProjectDocItem
    onClick: () => void
}) {
    const authorName = doc.author.name || doc.author.email || '未知成员'

    return (
        <div
            className="flex items-center py-2 px-2 rounded-md hover:bg-accent/50 group cursor-pointer transition-all relative"
            onClick={onClick}
        >
            <span className="mr-1 h-3 w-3 shrink-0 opacity-0" aria-hidden="true">
                <GripVertical className="h-3 w-3" />
            </span>
            {doc.docType === 'CONTRACT' ? (
                <FileSignature className="h-4 w-4 text-blue-500 mr-2 shrink-0" />
            ) : (
                <FileText className="h-4 w-4 text-muted-foreground mr-2 shrink-0" />
            )}

            <span className="text-sm flex-1 truncate">{doc.title || '无标题文档'}</span>

            <Badge
                variant="secondary"
                className="text-[10px] font-normal px-1.5 py-0 h-4 flex items-center gap-1 shrink-0 ml-2"
            >
                <span className="truncate max-w-[88px]">{authorName}</span>
            </Badge>

            <span className="text-xs text-muted-foreground ml-2 shrink-0">
                {formatDate(doc.updatedAt)}
            </span>
        </div>
    )
}

// 文档节点组件
function DocNode({
    doc,
    onClick,
    onRename,
    onDelete,
    folders,
    onMoveToFolder,
    onDropDocToCurrentFolder,
}: {
    doc: PersonalDocItem
    onClick: () => void
    onRename: (newName: string) => Promise<void>
    onDelete: () => Promise<void>
    folders: PersonalFolderItem[]
    onMoveToFolder: (folderId: string | null) => Promise<void>
    onDropDocToCurrentFolder?: (draggedDocId: string) => Promise<void>
}) {
    const [isRenaming, setIsRenaming] = React.useState(false)
    const [renameValue, setRenameValue] = React.useState('')
    const [isDragging, setIsDragging] = React.useState(false)
    const renameInputRef = React.useRef<HTMLInputElement>(null)
    const preventMenuAutoFocusRef = React.useRef(false)

    const handleStartRename = () => {
        preventMenuAutoFocusRef.current = true
        setRenameValue(doc.title)
        setIsRenaming(true)
        setTimeout(() => {
            renameInputRef.current?.focus()
            renameInputRef.current?.select()
        }, 50)
    }

    const handleConfirmRename = async () => {
        const trimmed = renameValue.trim()
        if (trimmed && trimmed !== doc.title) {
            await onRename(trimmed)
        }
        setIsRenaming(false)
    }

    // 拖拽处理
    const [dropPosition, setDropPosition] = React.useState<'top' | 'bottom' | null>(null)

    const handleDragStart = (e: React.DragEvent) => {
        e.dataTransfer.setData('text/plain', doc.id)
        e.dataTransfer.setData('docId', doc.id)
        e.dataTransfer.effectAllowed = 'move'
        setIsDragging(true)
    }

    const handleDragEnd = () => {
        setIsDragging(false)
        setDropPosition(null)
    }

    const handleDragOver = (e: React.DragEvent) => {
        if (!onDropDocToCurrentFolder) {
            return
        }

        e.preventDefault()
        e.stopPropagation()
        const rect = e.currentTarget.getBoundingClientRect()
        const midY = rect.top + rect.height / 2
        if (e.clientY < midY) {
            setDropPosition('top')
        } else {
            setDropPosition('bottom')
        }
    }

    const handleDragLeave = () => {
        setDropPosition(null)
    }

    const handleDrop = async (e: React.DragEvent) => {
        if (!onDropDocToCurrentFolder) {
            return
        }

        e.preventDefault()
        e.stopPropagation()
        setDropPosition(null)
        // 获取被拖拽的文档 ID
        const draggedDocId = getDraggedDocId(e.dataTransfer)

        // 如果是自己，不处理
        if (draggedDocId === doc.id) return

        // 移动到当前文档所在的文件夹（或者根目录）
        await onDropDocToCurrentFolder(draggedDocId)
    }

    return (
        <div
            className={cn(
                "flex items-center py-2 px-2 rounded-md hover:bg-accent/50 group cursor-pointer transition-all relative",
                isDragging && "opacity-50",
                dropPosition === 'top' && "border-t-2 border-primary z-10",
                dropPosition === 'bottom' && "border-b-2 border-primary z-10"
            )}
            onClick={onClick}
            draggable
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            {/* 拖动手柄 */}
            <GripVertical className="h-3 w-3 text-muted-foreground/50 mr-1 shrink-0 opacity-0 group-hover:opacity-100 cursor-grab" />

            {doc.docType === 'CONTRACT' ? (
                <FileSignature className="h-4 w-4 text-blue-500 mr-2 shrink-0" />
            ) : (
                <FileText className="h-4 w-4 text-muted-foreground mr-2 shrink-0" />
            )}

            {isRenaming ? (
                <Input
                    ref={renameInputRef}
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === 'Enter') handleConfirmRename()
                        if (e.key === 'Escape') setIsRenaming(false)
                    }}
                    onBlur={handleConfirmRename}
                    onClick={(e) => e.stopPropagation()}
                    className="h-6 text-sm flex-1"
                />
            ) : (
                <span className="text-sm flex-1 truncate">{doc.title || '无标题文档'}</span>
            )}

            {/* 项目标识 - 按任务 item 样式 */}
            {doc.project && (
                <Badge
                    variant="secondary"
                    className="text-[10px] font-normal px-1.5 py-0 h-4 flex items-center gap-1 shrink-0 ml-2"
                >
                    <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: doc.project.color || '#6366F1' }}
                    />
                    <span className="truncate max-w-[60px]">{doc.project.name}</span>
                </Badge>
            )}

            {/* 创建日期 */}
            <span className="text-xs text-muted-foreground ml-2 shrink-0">
                {formatDate(doc.createdAt)}
            </span>

            <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 ml-1 opacity-0 group-hover:opacity-100 shrink-0"
                    >
                        <MoreHorizontal className="h-4 w-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                    align="end"
                    onCloseAutoFocus={(event) => {
                        if (preventMenuAutoFocusRef.current) {
                            event.preventDefault()
                            preventMenuAutoFocusRef.current = false
                        }
                    }}
                >
                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleStartRename() }}>
                        <Pencil className="mr-2 h-4 w-4" />
                        重命名
                    </DropdownMenuItem>

                    {/* 移动到文件夹 */}
                    {folders.length > 0 && (
                        <>
                            {/* 移出文件夹（如果在文件夹中） */}
                            <DropdownMenuItem
                                onClick={(e) => {
                                    e.stopPropagation()
                                    onMoveToFolder(null)
                                }}
                            >
                                <FolderOutput className="mr-2 h-4 w-4" />
                                移出文件夹
                            </DropdownMenuItem>

                            <DropdownMenuSeparator />
                            <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                                移动到文件夹
                            </DropdownMenuItem>
                            {folders.map(folder => (
                                <DropdownMenuItem
                                    key={folder.id}
                                    onClick={(e) => {
                                        e.stopPropagation()
                                        onMoveToFolder(folder.id)
                                    }}
                                >
                                    <FolderInput className="mr-2 h-4 w-4" />
                                    {folder.name}
                                </DropdownMenuItem>
                            ))}
                        </>
                    )}

                    <DropdownMenuSeparator />
                    <DeleteMenuItem onDelete={onDelete} />
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    )
}
