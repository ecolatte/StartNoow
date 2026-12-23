'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import type { Editor } from '@tiptap/react'
import {
    MoreHorizontal,
    Share2,
    Trash2,
    Loader2,
    Users,
    LayoutGrid,
    FolderKanban,
    Check,
    Undo2,
    Redo2,
    FileText,
    FileCheck,
    Shield,
    Star,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    DropdownMenuSub,
    DropdownMenuSubTrigger,
    DropdownMenuSubContent,
    DropdownMenuPortal,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandItem,
    CommandList,
} from '@/components/ui/command'
import { AiEditor } from '@/components/editor'
import { getDoc, updateDoc, deleteDoc, createDoc, notifyDocEditEnd } from '@/app/actions/doc'
import {
    acquireDocumentEditLock,
    getDocumentEditLock,
    refreshDocumentEditLock,
    releaseDocumentEditLock,
    type DocumentEditLockActionResult,
    type DocumentEditLockStatus,
} from '@/app/actions/document-edit-lock'
import { getProjectMembers, type ProjectMemberData } from '@/app/actions/project-member'
import { getAllProjects } from '@/app/actions/project'
import { isDocumentStarred, toggleDocumentStar } from '@/app/actions/starred-docs'
import { updateDocumentType } from '@/app/actions/folder'
import { useDebouncedCallback } from '@/hooks/use-debounce'
import { useOperationScope } from '@/hooks/use-operation-scope'
import { useUIStore } from '@/stores/ui-store'
import { createAiInterventionIdentity } from '@/lib/ai/chat-agent-identity'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { DocReferencesSection } from './doc-references-section'
import { WorkspaceBreadcrumb, type BreadcrumbItem } from '@/components/workbench/workspace-breadcrumb'
import { getEditorLayoutCssVars } from '@/components/editor/layout'
import { AdaptiveToolbar } from '@/components/ui/adaptive-toolbar'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error'
type DocType = 'GENERAL' | 'CONTRACT'
type RichTextDocument = Record<string, unknown> | null

interface DocumentEditLockInfo {
    status: DocumentEditLockStatus
    lock: NonNullable<DocumentEditLockActionResult['lock']> | null
}

interface DocumentAuthorInfo {
    id: string
    name: string | null
    email: string
    avatarUrl?: string | null
}

const DOC_TYPE_LABELS: Record<DocType, string> = {
    GENERAL: '文档',
    CONTRACT: '合同',
}

const PROJECT_MEMBER_ROLE_LABELS: Record<ProjectMemberData['role'], string> = {
    OWNER: '负责人',
    MEMBER: '成员',
    EXTERNAL: '外部成员',
    VIEWER: '查看者',
}

const SYSTEM_SANS_FONT_STACK = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
const SYSTEM_MONO_FONT_STACK = 'ui-monospace, "SFMono-Regular", "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

// 检查文档内容是否为空
function isContentEmpty(content: Record<string, unknown> | null | undefined): boolean {
    if (!content) return true
    const contentArray = content.content as Array<Record<string, unknown>> | undefined
    if (!contentArray || !Array.isArray(contentArray)) return true
    if (contentArray.length === 0) return true

    // 检查是否所有节点都是空的
    return contentArray.every((node) => {
        const nodeContent = node.content as Array<Record<string, unknown>> | undefined
        if (!nodeContent || !Array.isArray(nodeContent)) return true
        return nodeContent.every((child) => {
            if (child.type === 'text') {
                const text = child.text as string | undefined
                return !text || text.trim() === ''
            }
            return true
        })
    })
}

interface DocumentWorkspaceProps {
    docId: string
    isNew?: boolean
    onBack?: () => void
    onDelete?: () => void
    onUpdate?: () => void
    onTitleChange?: (title: string) => void
    isFocused?: boolean
}

export function DocumentWorkspace({
    docId,
    isNew = false,
    onBack,
    onDelete,
    onUpdate,
    onTitleChange,
    isFocused = true,
}: DocumentWorkspaceProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const { data: session } = useSession()

    // 从 URL 参数读取 isNew 标记，优先于 props
    const isNewFromUrl = searchParams.get('isNew') === 'true'
    const isNewDoc = isNew || isNewFromUrl

    // isNewDoc 表示新建文档，设置 currentDocId 为 null，后续保存时会创建新文档
    const [currentDocId, setCurrentDocId] = React.useState<string | null>(isNewDoc ? null : docId)
    const [title, setTitle] = React.useState('')
    const [content, setContent] = React.useState<RichTextDocument>(null)
    const [isLoading, setIsLoading] = React.useState(true)
    const [saveStatus, setSaveStatus] = React.useState<SaveStatus>('saved')
    const [editorKey, setEditorKey] = React.useState(0)
    const [projectId, setProjectId] = React.useState<string | null>(null)
    const [projectName, setProjectName] = React.useState<string | null>(null)
    const [authorInfo, setAuthorInfo] = React.useState<DocumentAuthorInfo | null>(null)
    const [projectMembers, setProjectMembers] = React.useState<ProjectMemberData[]>([])
    const [isLoadingProjectMembers, setIsLoadingProjectMembers] = React.useState(false)
    const [folderName, setFolderName] = React.useState<string | null>(null)
    const [projects, setProjects] = React.useState<{ id: string; name: string }[]>([])
    const [titleHighlight, setTitleHighlight] = React.useState(false)
    // 文档设置状态
    const [folderId, setFolderId] = React.useState<string | null>(null)
    const [tags, setTags] = React.useState<string[]>([])
    const [docType, setDocType] = React.useState<DocType>('GENERAL')
    const [hasEditPermission, setHasEditPermission] = React.useState(true)
    const [editLockInfo, setEditLockInfo] = React.useState<DocumentEditLockInfo>({ status: 'owned', lock: null })
    const titleInputRef = React.useRef<HTMLInputElement>(null)
    const pendingChangesRef = React.useRef<{ title?: string; content?: unknown }>({})
    const editorRef = React.useRef<Editor | null>(null)
    // 用于在组件卸载时访问最新状态
    const stateRef = React.useRef({ currentDocId, title, content, isNew: isNewDoc })
    // 追踪文档加载时是否为空（用于自动删除空文档）
    const wasEmptyOnLoadRef = React.useRef(false)
    const [canUndo, setCanUndo] = React.useState(false)
    const [canRedo, setCanRedo] = React.useState(false)
    const [isStarred, setIsStarred] = React.useState(false)
    const [isTogglingStarred, setIsTogglingStarred] = React.useState(false)
    // 引用列表刷新 key，每次保存成功后增加
    const [referencesRefreshKey, setReferencesRefreshKey] = React.useState(0)
    const documentLayoutStyle = React.useMemo(() => getEditorLayoutCssVars('full', true), [])
    const previousLockStatusRef = React.useRef<DocumentEditLockStatus>('owned')
    const canEdit = !currentDocId || (hasEditPermission && editLockInfo.status === 'owned')
    const currentEditingUser = React.useMemo(() => {
        if (editLockInfo.status === 'locked' && editLockInfo.lock?.editor) {
            return editLockInfo.lock.editor
        }

        if (editLockInfo.status === 'owned') {
            return editLockInfo.lock?.editor ?? (session?.user ? {
                id: session.user.id,
                name: session.user.name ?? null,
                email: session.user.email ?? '',
                avatarUrl: session.user.image ?? null,
            } : null)
        }

        return null
    }, [editLockInfo.lock, editLockInfo.status, session?.user])

    // 从 URL 参数获取来源信息（浏览器原生导航方式）
    const tabSource = searchParams.get('source') as 'docs' | 'project' | undefined
    const tabProjectId = searchParams.get('sourceProjectId') || undefined
    const tabProjectName = searchParams.get('sourceProjectName') ? decodeURIComponent(searchParams.get('sourceProjectName')!) : undefined
    const tabFolderId = searchParams.get('folderId') || undefined
    const tabFolderName = searchParams.get('folderName') ? decodeURIComponent(searchParams.get('folderName')!) : undefined

    // 组件卸载时清理编辑器残留的 DOM 元素（如 block-handle）
    React.useEffect(() => {
        return () => {
            // 清理可能残留的编辑器浮动元素
            document.querySelectorAll('.block-handle-container').forEach(el => el.remove())
            document.querySelectorAll('.block-drop-indicator').forEach(el => el.remove())
        }
    }, [])

    // 同步 currentDocId：当切换到新建文档或不同文档时重置
    React.useEffect(() => {
        if (isNewDoc) {
            setCurrentDocId(null)
        } else {
            setCurrentDocId(docId)
        }
    }, [docId, isNewDoc])

    // 同步最新状态到 ref，以便在 cleanup 中访问
    React.useEffect(() => {
        stateRef.current = { currentDocId, title, content, isNew: isNewDoc }
    }, [currentDocId, title, content, isNewDoc])

    // 组件卸载时自动删除空文档，并发送更新通知
    React.useEffect(() => {
        return () => {
            const { currentDocId: docId, title: docTitle, content: docContent } = stateRef.current

            // 如果有 docId，发送编辑结束通知
            if (docId) {
                // 使用 notifyDocEditEnd 通知其他成员文档已更新（不阻塞）
                notifyDocEditEnd(docId).catch(console.error)
            }

            // 只处理加载时就是空的文档（新建或从数据库加载时为空）
            // 如果用户手动清空了已有内容的文档，不会被删除
            if (!wasEmptyOnLoadRef.current) return
            // 文档已保存到数据库，检查是否仍然为空
            if (docId) {
                const titleEmpty = !docTitle || docTitle.trim() === ''
                const contentEmpty = isContentEmpty(docContent)
                if (titleEmpty && contentEmpty) {
                    // 异步删除空文档
                    deleteDoc(docId).catch(console.error)
                }
            }
        }
    }, [])

    // 文档进入后默认聚焦标题输入框，便于直接开始输入
    React.useEffect(() => {
        if (isLoading || !canEdit || !isFocused) return

        const focusTitle = () => {
            const input = titleInputRef.current
            if (!input) return
            input.focus()
            const cursorPos = input.value.length
            input.setSelectionRange(cursorPos, cursorPos)
        }

        focusTitle()
        const timer1 = setTimeout(focusTitle, 100)
        const timer2 = setTimeout(focusTitle, 300)

        return () => {
            clearTimeout(timer1)
            clearTimeout(timer2)
        }
    }, [isLoading, canEdit, isFocused, docId])

    // 监听外部刷新事件
    React.useEffect(() => {
        const handleDocTitleUpdated = (event: CustomEvent<{ docId: string; title: string }>) => {
            if (event.detail.docId === docId) {
                setTitle(event.detail.title)
            }
        }
        window.addEventListener('doc-title-updated', handleDocTitleUpdated as EventListener)
        return () => {
            window.removeEventListener('doc-title-updated', handleDocTitleUpdated as EventListener)
        }
    }, [docId])

    // 加载文档数据
    React.useEffect(() => {
        async function loadDoc() {
            // 新建文档（通过 prop 或 URL 参数）跳过加载，使用默认状态
            if (isNewDoc) {
                console.log('[DocumentWorkspace] New doc, setting canEdit=true')
                setTitle('')
                // 设置空文档内容，格式与 Tiptap 兼容
                setContent({ type: 'doc', content: [{ type: 'paragraph' }] })
                setAuthorInfo(null)
                setHasEditPermission(true)
                setEditLockInfo({ status: 'owned', lock: null })
                setIsLoading(false)
                setEditorKey((prev) => prev + 1) // 强制重新创建编辑器
                // 新建文档初始状态为空
                wasEmptyOnLoadRef.current = true
                return
            }

            setIsLoading(true)
            const result = await getDoc(docId)

            if (result.success && result.data) {
                const docTitle = result.data.title || ''
                setTitle(docTitle)
                // 确保内容至少有一个空段落，否则编辑器无法输入
                const docContent = result.data.content || { type: 'doc', content: [{ type: 'paragraph' }] }
                // 如果内容是空文档，也添加一个空段落
                if (docContent.content && docContent.content.length === 0) {
                    docContent.content = [{ type: 'paragraph' }]
                }
                setContent(docContent)
                setProjectId(result.data.projectId || null)
                setProjectName(result.data.project?.name || null)
                setAuthorInfo(result.data.author || null)
                setFolderName(result.data.docFolder?.name || null)
                setFolderId(result.data.docFolderId || null)
                setTags(result.data.tags || [])
                setDocType(result.data.docType || 'GENERAL')
                const canUpdate = result.data.canEdit ?? true
                if (canUpdate) {
                    const lockResult = await acquireDocumentEditLock(docId)
                    if (lockResult.success && lockResult.status) {
                        previousLockStatusRef.current = lockResult.status
                        setHasEditPermission(lockResult.status !== 'forbidden')
                        setEditLockInfo({
                            status: lockResult.status,
                            lock: lockResult.lock ?? null,
                        })
                    } else {
                        previousLockStatusRef.current = 'available'
                        setHasEditPermission(true)
                        setEditLockInfo({ status: 'available', lock: null })
                    }
                } else {
                    previousLockStatusRef.current = 'forbidden'
                    setHasEditPermission(false)
                    setEditLockInfo({ status: 'forbidden', lock: null })
                }
                // 记录文档加载时是否为空（用于自动删除空文档）
                const titleEmpty = !docTitle.trim()
                const contentEmpty = isContentEmpty(docContent)
                wasEmptyOnLoadRef.current = titleEmpty && contentEmpty
                // Notify parent about the title for tab display
                if (docTitle) {
                    onTitleChange?.(docTitle)
                }
            } else {
                setTitle('')
                setContent({ type: 'doc', content: [{ type: 'paragraph' }] })
                setAuthorInfo(null)
                setHasEditPermission(false)
                setEditLockInfo({ status: 'forbidden', lock: null })
            }

            setIsLoading(false)
            setEditorKey((prev) => prev + 1)
        }

        loadDoc()
    }, [docId, isNewDoc])

    const applyEditLockResult = React.useCallback((result: DocumentEditLockActionResult, options?: { silent?: boolean }) => {
        if (!result.success || !result.status) {
            return
        }

        const previousStatus = previousLockStatusRef.current
        previousLockStatusRef.current = result.status
        setHasEditPermission(result.status !== 'forbidden')
        setEditLockInfo({
            status: result.status,
            lock: result.lock ?? null,
        })

        if (result.status === 'owned' && !pendingChangesRef.current.title && !pendingChangesRef.current.content) {
            setSaveStatus(prev => prev === 'error' ? 'saved' : prev)
        }

        if (!options?.silent && previousStatus === 'owned' && result.status === 'locked') {
            const editorName = result.lock?.editor.name || result.lock?.editor.email || '其他成员'
            toast.info(`${editorName} 已接管该文档，当前切换为只读`)
        }
    }, [])

    const syncEditLock = React.useCallback(
        async (mode: 'acquire' | 'refresh' | 'release' | 'status', force = false, options?: { silent?: boolean }) => {
            if (!currentDocId) return null

            const action = async () => {
                switch (mode) {
                    case 'acquire':
                        return acquireDocumentEditLock(currentDocId, { force })
                    case 'refresh':
                        return refreshDocumentEditLock(currentDocId)
                    case 'release':
                        return releaseDocumentEditLock(currentDocId)
                    case 'status':
                    default:
                        return getDocumentEditLock(currentDocId)
                }
            }

            const result = await action()
            if (result.success) {
                applyEditLockResult(result, options)
            } else if (!options?.silent) {
                toast.error(result.error || '文档编辑锁同步失败')
            }
            return result
        },
        [applyEditLockResult, currentDocId]
    )
    // 获取当前 workspace 上下文
    const currentContext = useUIStore((state) => state.currentContext)
    const triggerAiMessage = useUIStore((state) => state.triggerAiMessage)
    const currentWorkspaceId = currentContext.type === 'PERSONAL'
        ? currentContext.workspaceId || 'personal'
        : currentContext.workspaceId

    useOperationScope({
        workspaceId: currentWorkspaceId,
        surface: 'doc',
        rootEntity: {
            type: 'document',
            id: currentDocId || docId,
            name: title || undefined,
        },
        subView: docType,
        surfaceState: {
            folderId: folderId || undefined,
            folderName: folderName || undefined,
            projectId: projectId || undefined,
            projectName: projectName || undefined,
            isNewDoc,
        },
        enabled: isFocused,
    })

    // 加载项目列表
    React.useEffect(() => {
        async function loadProjects() {
            const workspaceId = currentContext.type === 'PERSONAL'
                ? 'personal'
                : currentContext.workspaceId
            const projectList = await getAllProjects(workspaceId)
            setProjects(projectList)
        }
        loadProjects()
    }, [currentContext])

    React.useEffect(() => {
        let cancelled = false

        if (!currentDocId) {
            setIsStarred(false)
            return
        }

        isDocumentStarred(currentDocId).then(starred => {
            if (!cancelled) {
                setIsStarred(starred)
            }
        }).catch(error => {
            console.error('Failed to load document star state:', error)
            if (!cancelled) {
                setIsStarred(false)
            }
        })

        return () => {
            cancelled = true
        }
    }, [currentDocId])

    React.useEffect(() => {
        if (!projectId) {
            setProjectMembers([])
            setIsLoadingProjectMembers(false)
            return
        }

        let cancelled = false
        setIsLoadingProjectMembers(true)

        getProjectMembers(projectId).then(result => {
            if (cancelled) return
            if (result.success) {
                setProjectMembers(result.members)
            } else {
                setProjectMembers([])
            }
        }).catch(error => {
            console.error('Failed to load project members:', error)
            if (!cancelled) {
                setProjectMembers([])
            }
        }).finally(() => {
            if (!cancelled) {
                setIsLoadingProjectMembers(false)
            }
        })

        return () => {
            cancelled = true
        }
    }, [projectId])

    React.useEffect(() => {
        if (isLoading || !currentDocId) return

        if (!hasEditPermission) {
            setEditLockInfo({ status: 'forbidden', lock: null })
            previousLockStatusRef.current = 'forbidden'
            return
        }

        if (editLockInfo.status !== 'available') {
            return
        }

        let cancelled = false

        ;(async () => {
            const result = await acquireDocumentEditLock(currentDocId)
            if (!cancelled && result.success) {
                applyEditLockResult(result, { silent: true })
            }
        })().catch(error => {
            console.error('Failed to acquire document edit lock:', error)
        })

        return () => {
            cancelled = true
        }
    }, [applyEditLockResult, currentDocId, editLockInfo.status, hasEditPermission, isLoading])

    React.useEffect(() => {
        if (!currentDocId) return

        const intervalMs = editLockInfo.status === 'owned' ? 15_000 : 10_000
        const mode = editLockInfo.status === 'owned' ? 'refresh' : 'status'

        const timer = window.setInterval(() => {
            syncEditLock(mode, false, { silent: true }).catch(error => {
                console.error('Failed to sync document edit lock:', error)
            })
        }, intervalMs)

        return () => {
            window.clearInterval(timer)
        }
    }, [currentDocId, editLockInfo.status, syncEditLock])

    React.useEffect(() => {
        if (!currentDocId || editLockInfo.status !== 'owned') return

        return () => {
            releaseDocumentEditLock(currentDocId).catch(error => {
                console.error('Failed to release document edit lock:', error)
            })
        }
    }, [currentDocId, editLockInfo.status])



    // 保存文档
    const saveDocument = React.useCallback(
        async (data: { title?: string; content?: unknown }, silent: boolean = true) => {
            if (currentDocId && (!canEdit || isLoading)) {
                return
            }

            const plainData = JSON.parse(JSON.stringify(data))

            if (!currentDocId) {
                setSaveStatus('saving')
                // 根据当前上下文确定 workspaceId
                const workspaceId = currentContext.type === 'PERSONAL'
                    ? 'personal'
                    : currentContext.workspaceId
                const createResult = await createDoc(
                    plainData.title || '',
                    projectId || undefined,
                    undefined,  // folderId
                    undefined,  // docFolderId
                    docType,
                    workspaceId  // workspaceId
                )

                if (createResult.success && createResult.data) {
                    const newId = createResult.data.id
                    setCurrentDocId(newId)
                    const lockResult = await acquireDocumentEditLock(newId)
                    if (!lockResult.success || lockResult.status === 'locked' || lockResult.status === 'forbidden') {
                        setSaveStatus('error')
                        applyEditLockResult(lockResult, { silent: true })
                        return
                    }
                    applyEditLockResult(lockResult, { silent: true })

                    if (plainData.content) {
                        // 新建文档后的第一次内容更新及其后续都设为 silent
                        await updateDoc(newId, { content: plainData.content }, silent)
                    }

                    setSaveStatus('saved')
                    onUpdate?.()
                    // 触发标题更新事件以更新资源管理器
                    if (plainData.title) {
                        window.dispatchEvent(new CustomEvent('doc-title-updated', {
                            detail: { docId: newId, title: plainData.title }
                        }))
                        if (isStarred) {
                            window.dispatchEvent(new Event('starred-docs-changed'))
                            window.dispatchEvent(new Event('starred-items-changed'))
                        }
                    }
                    return
                } else {
                    setSaveStatus('error')
                    return
                }
            }

            setSaveStatus('saving')
            // 普通更新使用 silent 参数
            const result = await updateDoc(currentDocId, plainData, silent)

            if (result.success) {
                if (result.aiIntervention?.triggered) {
                    triggerAiMessage(
                        result.aiIntervention.prompt,
                        createAiInterventionIdentity(
                            result.aiIntervention.aiEmployeeId,
                            result.aiIntervention.aiEmployeeName
                        )
                    )
                    toast.success(`已呼叫 ${result.aiIntervention.aiEmployeeName} 介入文档`)
                }
                setSaveStatus('saved')
                onUpdate?.()
                // 触发标题更新事件以更新资源管理器
                if (plainData.title) {
                    window.dispatchEvent(new CustomEvent('doc-title-updated', {
                        detail: { docId: currentDocId, title: plainData.title }
                    }))
                    if (isStarred) {
                        window.dispatchEvent(new Event('starred-docs-changed'))
                        window.dispatchEvent(new Event('starred-items-changed'))
                    }
                }
                // 刷新引用列表（仅在内容变更时）
                if (plainData.content) {
                    setReferencesRefreshKey(prev => prev + 1)
                }
            } else {
                setSaveStatus('error')
                console.error('Save failed:', result.error)
            }
        },
        [applyEditLockResult, canEdit, currentDocId, currentContext, docType, isLoading, isStarred, onUpdate, projectId, triggerAiMessage]
    )

    // 从内容中提取第一句作为标题
    const extractTitleFromContent = React.useCallback((json: unknown): string | null => {
        if (!json || typeof json !== 'object') return null

        const doc = json as {
            content?: Array<{
                type?: string
                content?: Array<{
                    type?: string
                    text?: string
                }>
            }>
        }

        if (!doc.content || !Array.isArray(doc.content)) return null

        // 遍历内容节点找到第一个有文本的段落
        for (const node of doc.content) {
            if (node.type === 'paragraph' && node.content && Array.isArray(node.content)) {
                for (const textNode of node.content) {
                    if (textNode.type === 'text' && textNode.text) {
                        // 获取第一句话（以句号、问号、感叹号结尾，或整个文本）
                        const text = textNode.text.trim()
                        const match = text.match(/^[^。！？.!?]+[。！？.!?]?/)
                        if (match && match[0].trim()) {
                            // 限制标题长度
                            const title = match[0].trim().slice(0, 50)
                            return title
                        }
                    }
                }
            }
        }
        return null
    }, [])

    // 防抖保存
    const debouncedSave = useDebouncedCallback(
        async (data: { title?: string; content?: unknown }) => {
            // 如果标题为空且有内容，尝试从内容提取标题
            const currentTitle = titleInputRef.current?.value || ''

            // 只有当传入的 data 中没有标题（说明是内容变更），且当前输入框为空时，才尝试自动提取
            if (!data.title && !currentTitle.trim() && data.content) {
                const extractedTitle = extractTitleFromContent(data.content)
                if (extractedTitle) {
                    data.title = extractedTitle
                    setTitle(extractedTitle)
                }
            }
            await saveDocument(data)
            pendingChangesRef.current = {}
        },
        1000
    )

    // 标题变化处理
    const handleTitleChange = React.useCallback(
        (newTitle: string) => {
            if (currentDocId && (!canEdit || isLoading)) return
            if (newTitle === title) return
            setTitle(newTitle)
            setSaveStatus('unsaved')
            pendingChangesRef.current.title = newTitle
            debouncedSave({ ...pendingChangesRef.current })
        },
        [canEdit, currentDocId, debouncedSave, isLoading, title]
    )

    // 监听 AI 修改标题事件
    React.useEffect(() => {
        const handleAiUpdateTitle = (event: CustomEvent<{ newTitle: string }>) => {
            const { newTitle } = event.detail
            if (currentDocId && (!canEdit || isLoading)) return
            if (newTitle === title) return
            setTitle(newTitle)
            setSaveStatus('unsaved')
            pendingChangesRef.current.title = newTitle
            debouncedSave({ ...pendingChangesRef.current })
            setTitleHighlight(true)
            setTimeout(() => setTitleHighlight(false), 2000)
        }

        window.addEventListener('ai-update-document-title', handleAiUpdateTitle as EventListener)
        return () => {
            window.removeEventListener('ai-update-document-title', handleAiUpdateTitle as EventListener)
        }
    }, [canEdit, currentDocId, debouncedSave, isLoading, title])

    // 内容变化处理
    const handleContentChange = React.useCallback(
        (_html: string, json: unknown) => {
            if (currentDocId && (!canEdit || isLoading)) return
            if (JSON.stringify(json) === JSON.stringify(content)) return
            setContent((json ?? null) as RichTextDocument)
            setSaveStatus('unsaved')
            pendingChangesRef.current.content = json
            debouncedSave({ ...pendingChangesRef.current })
        },
        [canEdit, content, currentDocId, debouncedSave, isLoading]
    )

    // Editor ready 处理
    const handleEditorReady = React.useCallback((editor: Editor) => {
        editorRef.current = editor

        const updateHistoryState = () => {
            setCanUndo(editor.can().undo())
            setCanRedo(editor.can().redo())
        }

        editor.on('transaction', updateHistoryState)
        updateHistoryState()
    }, [])

    const handleUndo = React.useCallback(() => {
        editorRef.current?.chain().focus().undo().run()
    }, [])

    const handleRedo = React.useCallback(() => {
        editorRef.current?.chain().focus().redo().run()
    }, [])

    const handleToggleStar = React.useCallback(async () => {
        if (!currentDocId || isTogglingStarred) return

        setIsTogglingStarred(true)
        try {
            const result = await toggleDocumentStar(currentDocId)
            if (result.success) {
                setIsStarred(result.isStarred ?? false)
                toast.success(result.autoEnabled ? '已添加星标，并自动开启了星标导航' : result.message)
                window.dispatchEvent(new Event('navigation-settings-changed'))
                window.dispatchEvent(new Event('starred-docs-changed'))
                window.dispatchEvent(new Event('starred-items-changed'))
            } else {
                toast.error(result.message)
            }
        } catch {
            toast.error('操作失败')
        } finally {
            setIsTogglingStarred(false)
        }
    }, [currentDocId, isTogglingStarred])

    const handleDelete = React.useCallback(async () => {
        if (!currentDocId) return

        const confirmed = window.confirm('确定要删除这个文档吗？此操作不可撤销。')
        if (!confirmed) return

        const result = await deleteDoc(currentDocId)
        if (result.success) {
            window.dispatchEvent(new Event('starred-docs-changed'))
            window.dispatchEvent(new Event('starred-items-changed'))
            onDelete?.()
        } else {
            toast.error('删除失败: ' + result.error)
        }
    }, [currentDocId, onDelete])

    const handleDocTypeChange = React.useCallback(async (nextDocType: DocType) => {
        if (nextDocType === docType) return

        if (!currentDocId) {
            setDocType(nextDocType)
            return
        }

        if (!canEdit) return

        const previousDocType = docType
        setDocType(nextDocType)
        setSaveStatus('saving')

        const result = await updateDocumentType(currentDocId, nextDocType)
        if (result.success) {
            setSaveStatus('saved')
        } else {
            setDocType(previousDocType)
            setSaveStatus('error')
            toast.error(result.error || '更新文档类型失败')
        }
    }, [canEdit, currentDocId, docType])

    const handleExportPDF = React.useCallback(async () => {
        const element = document.getElementById('document-export-container')
        if (!element) return

        const toastId = toast.loading('正在准备导出...')

        try {
            // 创建一个隐藏的 iframe 用于打印
            const iframe = document.createElement('iframe')
            iframe.style.position = 'absolute'
            iframe.style.top = '-9999px'
            iframe.style.left = '-9999px'
            iframe.style.width = '210mm' // A4 宽度
            iframe.style.height = '297mm'
            document.body.appendChild(iframe)

            const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document
            if (!iframeDoc) {
                throw new Error('无法创建打印文档')
            }

            // 获取文档内容的 HTML
            const contentHtml = element.innerHTML

            // 构建打印 HTML，使用简化的样式
            iframeDoc.open()
            iframeDoc.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="utf-8">
                    <title>${title || '文档'}</title>
                    <style>
                        * {
                            box-sizing: border-box;
                            margin: 0;
                            padding: 0;
                        }
                        body {
                            font-family: ${SYSTEM_SANS_FONT_STACK};
                            font-size: 14px;
                            line-height: 1.6;
                            color: #1f2937;
                            padding: 40px;
                            background: white;
                        }
                        h1 { font-size: 2em; font-weight: bold; margin: 0.67em 0; color: #111827; }
                        h2 { font-size: 1.5em; font-weight: bold; margin: 0.83em 0; color: #1f2937; }
                        h3 { font-size: 1.17em; font-weight: bold; margin: 1em 0; color: #374151; }
                        p { margin: 1em 0; }
                        ul, ol { margin: 1em 0; padding-left: 2em; }
                        li { margin: 0.5em 0; }
                        ol { list-style-type: decimal; }
                        ol li { padding-left: 0.5em; }
                        ol li::marker { color: #3b82f6; font-weight: 600; }
                        blockquote {
                            margin: 1em 0;
                            padding-left: 1em;
                            border-left: 3px solid #3b82f6;
                            color: #4b5563;
                        }
                        code {
                            background: #f3f4f6;
                            padding: 0.2em 0.4em;
                            border-radius: 3px;
                            font-family: ${SYSTEM_MONO_FONT_STACK};
                            font-size: 0.9em;
                        }
                        pre {
                            background: #1f2937;
                            color: #e5e7eb;
                            padding: 1em;
                            border-radius: 6px;
                            overflow-x: auto;
                            margin: 1em 0;
                        }
                        pre code {
                            background: transparent;
                            padding: 0;
                            color: inherit;
                        }
                        table {
                            border-collapse: collapse;
                            width: 100%;
                            margin: 1em 0;
                        }
                        th, td {
                            border: 1px solid #e5e7eb;
                            padding: 8px 12px;
                            text-align: left;
                        }
                        th {
                            background: #f9fafb;
                            font-weight: 600;
                        }
                        a {
                            color: #3b82f6;
                            text-decoration: underline;
                        }
                        img {
                            max-width: 100%;
                            height: auto;
                        }
                        /* 隐藏编辑器特有元素 */
                        .block-handle-container,
                        .ProseMirror-gapcursor,
                        [data-placeholder]::before {
                            display: none !important;
                        }
                        /* 移除文档类型标签 */
                        .rounded-full {
                            display: none;
                        }
                        @media print {
                            body {
                                padding: 0;
                            }
                            @page {
                                margin: 20mm;
                                size: A4;
                            }
                        }
                    </style>
                </head>
                <body>
                    ${contentHtml}
                </body>
                </html>
            `)
            iframeDoc.close()

            // 等待 iframe 内容加载完成
            await new Promise(resolve => setTimeout(resolve, 500))

            toast.dismiss(toastId)

            // 触发 iframe 的打印
            // 注意：这仍然会显示打印对话框，但用户可以选择"另存为 PDF"
            // 这是浏览器安全限制下最稳定的方案
            iframe.contentWindow?.print()

            // 打印后清理 iframe
            setTimeout(() => {
                document.body.removeChild(iframe)
            }, 1000)

        } catch (error) {
            console.error('PDF export failed:', error)
            toast.error('导出失败', { id: toastId })
        }
    }, [title])

    const handleLinkProject = React.useCallback(
        async (newProjectId: string | null) => {
            const selectedProject = projects.find((p) => p.id === newProjectId)

            if (!currentDocId) {
                setProjectId(newProjectId)
                setProjectName(selectedProject?.name || null)
                return
            }

            if (!canEdit) return

            setSaveStatus('saving')
            const result = await updateDoc(currentDocId, { projectId: newProjectId }, false) // 关联项目变更不是高频操作，不静默

            if (result.success) {
                setProjectId(newProjectId)
                setProjectName(selectedProject?.name || null)
                setSaveStatus('saved')
            } else {
                setSaveStatus('error')
            }
        },
        [canEdit, currentDocId, projects]
    )

    const documentMemberSummary = React.useMemo(() => {
        if (projectId) {
            if (isLoadingProjectMembers) return '加载成员中...'
            if (projectMembers.length === 0) return '暂无成员'
            return `${projectMembers.length} 名成员`
        }

        return authorInfo?.name || authorInfo?.email || '仅作者'
    }, [authorInfo?.email, authorInfo?.name, isLoadingProjectMembers, projectId, projectMembers.length])

    // 构建面包屑项 - 必须在所有早期返回之前调用，遵循 React Hooks 规则
    const breadcrumbItems = React.useMemo((): BreadcrumbItem[] => {
        const items: BreadcrumbItem[] = []
        const displayTitle = isNewDoc && !currentDocId ? '新建文档' : (title || '新建文档')
        // 优先使用 URL 参数中的文件夹名称/ID，其次是从数据库加载的
        const displayFolderName = tabFolderName || folderName
        const displayFolderId = tabFolderId || folderId

        // 根据来源构建面包屑
        if (tabSource === 'project' && tabProjectId) {
            // 从项目详情页进入：项目 > 项目名称 > 文档名称
            items.push({
                label: '项目',
                onClick: () => router.push(`/dashboard?view=projects`),
            })
            items.push({
                label: tabProjectName || projectName || '项目',
                onClick: () => router.push(`/dashboard?view=project&id=${tabProjectId}`),
            })
            items.push({ label: displayTitle })
        } else {
            // 从文档页面进入（或无来源信息）：文档 > 文件夹（可选）> 文档名称
            items.push({
                label: '文档',
                onClick: () => {
                    // 需要传递当前 workspaceId 以正确加载 doc explorer
                    const wsId = currentContext.type === 'PERSONAL' ? 'personal' : currentContext.workspaceId
                    router.push(`/dashboard?view=docs&id=${wsId}`)
                },
            })
            if (displayFolderName) {
                // 文件夹可点击，返回文档页并展开该文件夹
                items.push({
                    label: displayFolderName,
                    onClick: () => {
                        // 传递 expandFolder 参数，让 docs-explorer 展开对应文件夹
                        const wsId = currentContext.type === 'PERSONAL' ? 'personal' : currentContext.workspaceId
                        const params = new URLSearchParams({ view: 'docs', id: wsId })
                        if (displayFolderId) {
                            params.set('expandFolder', displayFolderId)
                        }
                        router.push(`/dashboard?${params.toString()}`)
                    },
                })
            }
            items.push({ label: displayTitle })
        }

        return items
    }, [tabSource, tabProjectId, tabProjectName, projectName, tabFolderId, tabFolderName, folderId, folderName, title, isNewDoc, currentDocId, router])

    if (isLoading) {
        return (
            <div className="flex h-full items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        )
    }

    return (
        <div className="flex h-full flex-col">
            {/* 顶部工具栏 - header */}
            <div className="flex h-10 items-center justify-between border-b border-border/40 shrink-0" style={{ paddingLeft: '36px', paddingRight: '28px' }}>
                <WorkspaceBreadcrumb
                    items={breadcrumbItems}
                    rightContent={
                        <div className="flex items-center">
                            <div className="relative -left-1">
                                <SaveStatusIndicator status={saveStatus} />
                            </div>
                            <div className="ml-3.5 flex items-center pr-4">
                                <DocumentEditingUserIndicator
                                    status={editLockInfo.status}
                                    editor={currentEditingUser}
                                />
                            </div>
                            <div className="h-4 w-px shrink-0 bg-border/60" />
                        </div>
                    }
                />

                <div className="flex items-center gap-2 pl-4">
                    {/* 撤销/重做按钮 */}
                    <div className="flex items-center pr-1">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={handleUndo}
                            disabled={!canUndo}
                            title="撤销 (Cmd+Z)"
                        >
                            <Undo2 className="h-4 w-4" />
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={handleRedo}
                            disabled={!canRedo}
                            title="重做 (Cmd+Shift+Z)"
                        >
                            <Redo2 className="h-4 w-4" />
                        </Button>
                    </div>

                    {/* 风险评估按钮 - 仅合同类型显示 */}
                    {docType === 'CONTRACT' && currentDocId && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs gap-1.5 text-amber-600 border-amber-200 hover:bg-amber-50 hover:border-amber-300 dark:text-amber-400 dark:border-amber-800 dark:hover:bg-amber-950"
                            onClick={() => {
                                // 触发 AI 消息发送合同审核请求
                                window.dispatchEvent(new CustomEvent('ai-send-message', {
                                    detail: { message: `请帮我审核这份合同 ${title ? `"${title}"` : ''}` }
                                }))
                            }}
                            title="AI 风险评估"
                        >
                            <Shield className="h-3.5 w-3.5" />
                            <span>风险评估</span>
                        </Button>
                    )}

                    <div className="mx-1 h-4 w-px shrink-0 bg-border/60" />

                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground"
                        onClick={handleToggleStar}
                        disabled={!currentDocId || isTogglingStarred}
                        title={!currentDocId ? '保存后可星标' : isStarred ? '取消星标' : '添加星标'}
                    >
                        <Star className={cn('h-4 w-4', isStarred && 'fill-yellow-400 text-yellow-400')} />
                    </Button>

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuSub>
                                <DropdownMenuSubTrigger>
                                    <FolderKanban className="mr-2 h-4 w-4" />
                                    关联项目
                                    {projectName && (
                                        <span className="ml-auto text-xs text-muted-foreground">
                                            {projectName}
                                        </span>
                                    )}
                                </DropdownMenuSubTrigger>
                                <DropdownMenuPortal>
                                    <DropdownMenuSubContent>
                                        <DropdownMenuItem
                                            onClick={() => handleLinkProject(null)}
                                            disabled={!projectId}
                                        >
                                            <span className="mr-2 h-4 w-4" />
                                            不关联项目
                                            {!projectId && <Check className="ml-auto h-4 w-4" />}
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        {projects.length > 0 ? (
                                            projects.map((project) => (
                                                <DropdownMenuItem
                                                    key={project.id}
                                                    onClick={() => handleLinkProject(project.id)}
                                                >
                                                    <FolderKanban className="mr-2 h-4 w-4" />
                                                    {project.name}
                                                    {projectId === project.id && (
                                                        <Check className="ml-auto h-4 w-4" />
                                                    )}
                                                </DropdownMenuItem>
                                            ))
                                        ) : (
                                            <DropdownMenuItem disabled>
                                                暂无项目
                                            </DropdownMenuItem>
                                        )}
                                    </DropdownMenuSubContent>
                                </DropdownMenuPortal>
                            </DropdownMenuSub>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem>
                                <Share2 className="mr-2 h-4 w-4" />
                                分享
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={handleExportPDF}>导出为 PDF</DropdownMenuItem>
                            <DropdownMenuItem>导出为 Markdown</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                className="text-destructive"
                                onClick={handleDelete}
                                disabled={!currentDocId}
                            >
                                <Trash2 className="mr-2 h-4 w-4" />
                                删除文档
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {/* 编辑区域 */}
            <div className="flex-1 overflow-auto">
                <div
                    className="ai-editor-layout-root mx-auto max-w-4xl px-4 py-8"
                    style={documentLayoutStyle}
                >
                    <div data-editor-shell className="ai-editor-layout-shell relative">
                        <div
                            data-editor-block-handle-layer
                            className="pointer-events-none absolute inset-0 z-20 overflow-visible"
                        />
                        <div aria-hidden="true" />
                        <div id="document-export-container" className="ai-editor-layout-column">
                            {/* 标题输入 */}
                            <input
                                ref={titleInputRef}
                                type="text"
                                value={title}
                                onChange={(e) => handleTitleChange(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault()
                                        // 聚焦到编辑器
                                        editorRef.current?.chain().focus().run()
                                    }
                                }}
                                placeholder="输入文档标题..."
                                readOnly={!canEdit}
                                className={`mb-6 w-full border-none bg-transparent text-[2rem] font-bold tracking-[-0.02em] placeholder:text-muted-foreground/40 focus:outline-none transition-[background-color,box-shadow] duration-300 rounded-lg mx-0 leading-tight ${titleHighlight
                                    ? 'bg-yellow-100 dark:bg-yellow-900/30 ring-2 ring-yellow-400/50'
                                    : ''
                                    }${!canEdit ? ' cursor-default' : ''}`}
                                style={{
                                    paddingLeft: 'var(--editor-padding-x)',
                                    paddingRight: 'var(--editor-padding-x)',
                                    fontFamily: SYSTEM_SANS_FONT_STACK,
                                }}
                            />

                            <div className="ai-editor-layout-prose mb-6">
                                <AdaptiveToolbar className="mt-1.5 min-h-[28px]">
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1.5 font-normal text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-md">
                                                {docType === 'CONTRACT' ? (
                                                    <FileCheck className="h-3.5 w-3.5 text-amber-500" />
                                                ) : (
                                                    <FileText className="h-3.5 w-3.5" />
                                                )}
                                                <span className="text-foreground">{DOC_TYPE_LABELS[docType]}</span>
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[220px] p-0" align="start">
                                            <Command>
                                                <CommandList>
                                                    <CommandEmpty>暂无文档类型</CommandEmpty>
                                                    <CommandGroup>
                                                        <CommandItem onSelect={() => handleDocTypeChange('GENERAL')}>
                                                            <FileText className="h-4 w-4" />
                                                            <span>文档</span>
                                                            {docType === 'GENERAL' && <Check className="ml-auto h-4 w-4" />}
                                                        </CommandItem>
                                                        <CommandItem onSelect={() => handleDocTypeChange('CONTRACT')}>
                                                            <FileCheck className="h-4 w-4 text-amber-500" />
                                                            <span>合同</span>
                                                            {docType === 'CONTRACT' && <Check className="ml-auto h-4 w-4" />}
                                                        </CommandItem>
                                                    </CommandGroup>
                                                </CommandList>
                                            </Command>
                                        </PopoverContent>
                                    </Popover>

                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1.5 font-normal text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-md">
                                                <Users className="h-3.5 w-3.5" />
                                                <span className="text-foreground truncate max-w-[140px]">{documentMemberSummary}</span>
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[280px] p-0" align="start">
                                            <div className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
                                                {projectId ? '项目成员' : '文档成员'}
                                            </div>
                                            <div className="max-h-[260px] overflow-y-auto p-2 space-y-1">
                                                {projectId ? (
                                                    isLoadingProjectMembers ? (
                                                        <div className="px-2 py-3 text-sm text-muted-foreground">加载中...</div>
                                                    ) : projectMembers.length === 0 ? (
                                                        <div className="px-2 py-3 text-sm text-muted-foreground">暂无项目成员</div>
                                                    ) : (
                                                        projectMembers.map((member) => (
                                                            <div key={member.id} className="flex items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-muted/50">
                                                                <div className="flex min-w-0 items-center gap-2">
                                                                    <Avatar className="h-7 w-7">
                                                                        <AvatarImage src={member.user.avatarUrl || undefined} />
                                                                        <AvatarFallback className="text-[10px]">
                                                                            {(member.user.name || member.user.email || 'U').slice(0, 1).toUpperCase()}
                                                                        </AvatarFallback>
                                                                    </Avatar>
                                                                    <div className="min-w-0">
                                                                        <div className="truncate text-sm text-foreground">
                                                                            {member.user.name || member.user.email}
                                                                        </div>
                                                                        <div className="truncate text-xs text-muted-foreground">
                                                                            {member.user.email}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                                <span className="shrink-0 text-xs text-muted-foreground">
                                                                    {PROJECT_MEMBER_ROLE_LABELS[member.role]}
                                                                </span>
                                                            </div>
                                                        ))
                                                    )
                                                ) : (
                                                    <div className="flex items-center justify-between gap-3 rounded-md px-2 py-2">
                                                        <div className="flex min-w-0 items-center gap-2">
                                                            <Avatar className="h-7 w-7">
                                                                <AvatarImage src={authorInfo?.avatarUrl || undefined} />
                                                                <AvatarFallback className="text-[10px]">
                                                                    {(authorInfo?.name || authorInfo?.email || 'U').slice(0, 1).toUpperCase()}
                                                                </AvatarFallback>
                                                            </Avatar>
                                                            <div className="min-w-0">
                                                                <div className="truncate text-sm text-foreground">
                                                                    {authorInfo?.name || authorInfo?.email || '作者'}
                                                                </div>
                                                                {authorInfo?.email && (
                                                                    <div className="truncate text-xs text-muted-foreground">{authorInfo.email}</div>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <span className="shrink-0 text-xs text-muted-foreground">作者</span>
                                                    </div>
                                                )}
                                            </div>
                                        </PopoverContent>
                                    </Popover>

                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1.5 font-normal text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-md">
                                                <LayoutGrid className="h-3.5 w-3.5" />
                                                <span>项目</span>
                                                <span className="text-foreground truncate max-w-[140px]">{projectName || '未关联'}</span>
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[220px] p-0" align="start">
                                            <Command>
                                                <CommandList>
                                                    <CommandEmpty>未找到项目</CommandEmpty>
                                                    <CommandGroup>
                                                        <CommandItem onSelect={() => handleLinkProject(null)}>
                                                            <LayoutGrid className="h-4 w-4 text-muted-foreground" />
                                                            <span>未关联</span>
                                                            {!projectId && <Check className="ml-auto h-4 w-4" />}
                                                        </CommandItem>
                                                        {projects.map((project) => (
                                                            <CommandItem key={project.id} onSelect={() => handleLinkProject(project.id)}>
                                                                <FolderKanban className="h-4 w-4" />
                                                                <span className="truncate">{project.name}</span>
                                                                {projectId === project.id && <Check className="ml-auto h-4 w-4" />}
                                                            </CommandItem>
                                                        ))}
                                                    </CommandGroup>
                                                </CommandList>
                                            </Command>
                                        </PopoverContent>
                                    </Popover>
                                </AdaptiveToolbar>
                            </div>

                            {/* Tiptap 编辑器 */}
                            <AiEditor
                                key={editorKey}
                                content={content ?? undefined}
                                onChange={handleContentChange}
                                onEditorReady={handleEditorReady}
                                editable={canEdit}
                                inheritLayout
                                className="min-h-[500px]"
                            />

                            {/* 引用与被引用列表 */}
                            {currentDocId && !isNewDoc && (
                                <DocReferencesSection docId={currentDocId} refreshKey={referencesRefreshKey} />
                            )}
                        </div>
                        <div aria-hidden="true" />
                    </div>
                </div>
            </div>
        </div>
    )
}

// 保存状态指示器组件
function SaveStatusIndicator({ status }: { status: SaveStatus }) {
    switch (status) {
        case 'unsaved':
            return <span className="text-xs text-amber-500">• 未保存</span>
        case 'saving':
            return (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    保存中...
                </span>
            )
        case 'saved':
            return <span className="text-xs text-green-500">✓ 已保存</span>
        case 'error':
            return <span className="text-xs text-red-500">✗ 保存失败</span>
        default:
            return null
    }
}

function DocumentEditingUserIndicator({
    status,
    editor,
}: {
    status: DocumentEditLockStatus
    editor: NonNullable<DocumentEditLockActionResult['lock']>['editor'] | null
}) {
    if (!editor) {
        return null
    }

    const displayName = editor.name || editor.email || '其他成员'
    const isLockedByOtherUser = status === 'locked'
    const statusText = isLockedByOtherUser ? '正在编辑此文档' : null

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <div
                    className={cn(
                        'relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-[1.04]',
                        isLockedByOtherUser ? 'text-amber-600' : 'text-emerald-600'
                    )}
                    aria-label={displayName}
                >
                    <Avatar className="h-6 w-6">
                        <AvatarImage src={editor.avatarUrl || undefined} />
                        <AvatarFallback className="text-[10px]">
                            {displayName.slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                    </Avatar>
                    <span
                        className={cn(
                            'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-background',
                            isLockedByOtherUser ? 'bg-amber-500' : 'bg-emerald-500'
                        )}
                    />
                </div>
            </TooltipTrigger>
            <TooltipContent
                side="bottom"
                sideOffset={8}
                hideArrow
                className="border border-border bg-white px-2.5 py-2 text-slate-950 shadow-md"
            >
                <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-slate-950">{displayName}</span>
                    {statusText ? (
                        <span className="text-[11px] text-slate-500">{statusText}</span>
                    ) : null}
                </div>
            </TooltipContent>
        </Tooltip>
    )
}
