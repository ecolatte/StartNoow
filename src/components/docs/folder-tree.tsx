'use client'

import * as React from 'react'
import {
    ChevronRight,
    ChevronDown,
    Folder,
    FolderOpen,
    FileText,
    FileCheck,
    Plus,
    MoreHorizontal,
    Pencil,
    Trash2,
    FolderPlus,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
    createFolder,
    renameFolder,
    deleteFolder,
} from '@/app/actions/folder'
import {
    renameDoc,
    deleteDoc,
    moveDocToFolder,
    createDoc,
} from '@/app/actions/doc'
import { useUIStore } from '@/stores/ui-store'

// 拖拽位置类型
type DropPosition = 'before' | 'after' | 'inside' | null

// 类型定义
export interface DocumentItem {
    id: string
    title: string
    docType: string
    tags: string[]
    updatedAt: Date
    project?: { id: string; name: string } | null
}

export interface FolderItem {
    id: string
    name: string
    parentId: string | null
    order: number
    children: FolderItem[]
    documents: DocumentItem[]
}

interface FolderTreeProps {
    folders: FolderItem[]
    rootDocuments: DocumentItem[]
    selectedDocId?: string | null
    currentFolderId?: string | null
    onSelectDocument: (docId: string) => void
    onSelectFolder?: (folderId: string | null) => void
    onRefresh: () => void
    onCreateDoc?: () => void
}

// 文件夹节点组件
function FolderNode({
    folder,
    level = 0,
    selectedDocId,
    currentFolderId,
    onSelectDocument,
    onSelectFolder,
    onRefresh,
}: {
    folder: FolderItem
    level?: number
    selectedDocId?: string | null
    currentFolderId?: string | null
    onSelectDocument: (docId: string) => void
    onSelectFolder?: (folderId: string | null) => void
    onRefresh: () => void
}) {
    const [isExpanded, setIsExpanded] = React.useState(true)
    const [isEditing, setIsEditing] = React.useState(false)
    const [editName, setEditName] = React.useState(folder.name)
    const [isCreatingSubfolder, setIsCreatingSubfolder] = React.useState(false)
    const [newFolderName, setNewFolderName] = React.useState('')
    const [isDragOver, setIsDragOver] = React.useState(false)
    const [isSubmittingSubfolder, setIsSubmittingSubfolder] = React.useState(false)
    const inputRef = React.useRef<HTMLInputElement>(null)
    const nodeRef = React.useRef<HTMLDivElement>(null)

    // 进入编辑模式时自动选中文本
    React.useEffect(() => {
        if (isEditing) {
            // 延迟执行确保 DOM 已渲染
            const timer = setTimeout(() => {
                if (inputRef.current) {
                    inputRef.current.focus()
                    inputRef.current.select()
                }
            }, 0)
            return () => clearTimeout(timer)
        }
    }, [isEditing])

    // 开始编辑
    const startEditing = React.useCallback(() => {
        setEditName(folder.name)
        setIsEditing(true)
    }, [folder.name])

    const handleDrop = async (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        setIsDragOver(false)
        const docId = e.dataTransfer.getData('text/plain')
        if (docId) {
            await moveDocToFolder(docId, folder.id)
            setIsExpanded(true)
            onRefresh()
        }
    }

    const handleRename = async () => {
        if (editName.trim() && editName !== folder.name) {
            await renameFolder(folder.id, editName.trim())
            onRefresh()
        }
        setIsEditing(false)
    }

    const handleDelete = async () => {
        if (confirm(`确定要删除文件夹 "${folder.name}" 吗？删除该文件夹会同步删除内容的所有文档。`)) {
            await deleteFolder(folder.id)
            onRefresh()
        }
    }

    const handleCreateSubfolder = async () => {
        if (newFolderName.trim() && !isSubmittingSubfolder) {
            setIsSubmittingSubfolder(true)
            try {
                const result = await createFolder(newFolderName.trim(), folder.id)
                if (result.success) {
                    setNewFolderName('')
                    setIsCreatingSubfolder(false)
                    setIsExpanded(true)
                    onRefresh()
                }
            } finally {
                setIsSubmittingSubfolder(false)
            }
        }
    }

    const hasContent = folder.children.length > 0 || folder.documents.length > 0

    return (
        <div className="select-none">
            <ContextMenu>
                <ContextMenuTrigger asChild>
                    <div
                        ref={nodeRef}
                        tabIndex={0}
                        className={cn(
                            'group flex items-center gap-1 px-2 py-1.5 rounded-md cursor-pointer hover:bg-accent/50',
                            'transition-colors outline-none focus:ring-2 focus:ring-primary/50',
                            currentFolderId === folder.id && 'bg-accent/30',
                            isDragOver && 'bg-primary/20 ring-2 ring-primary/50'
                        )}
                        style={{ paddingLeft: `${level * 12 + 8}px` }}
                        onClick={() => {
                            setIsExpanded(!isExpanded)
                            onSelectFolder?.(folder.id)
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !isEditing) {
                                e.preventDefault()
                                startEditing()
                            }
                        }}
                        onDragOver={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            setIsDragOver(true)
                        }}
                        onDragLeave={(e) => {
                            e.preventDefault()
                            setIsDragOver(false)
                        }}
                        onDrop={handleDrop}
                    >
                        {/* 展开/折叠图标 */}
                        <span className="w-4 h-4 flex items-center justify-center">
                            {hasContent ? (
                                isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                                ) : (
                                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                                )
                            ) : null}
                        </span>

                        {/* 文件夹图标 */}
                        {isExpanded ? (
                            <FolderOpen className="h-4 w-4 text-muted-foreground" />
                        ) : (
                            <Folder className="h-4 w-4 text-muted-foreground" />
                        )}

                        {/* 文件夹名称 */}
                        {isEditing ? (
                            <input
                                ref={inputRef}
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                onBlur={handleRename}
                                onKeyDown={(e) => {
                                    e.stopPropagation()
                                    if (e.key === 'Enter') handleRename()
                                    if (e.key === 'Escape') {
                                        setEditName(folder.name)
                                        setIsEditing(false)
                                    }
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="h-6 px-1 text-sm flex-1 border rounded bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                        ) : (
                            <span className="flex-1 text-sm truncate">{folder.name}</span>
                        )}

                        {/* 操作按钮 */}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 opacity-0 group-hover:opacity-100"
                                >
                                    <MoreHorizontal className="h-3.5 w-3.5" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40">
                                <DropdownMenuItem onClick={() => setIsCreatingSubfolder(true)}>
                                    <FolderPlus className="mr-2 h-4 w-4" />
                                    新建子文件夹
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => setIsEditing(true)}>
                                    <Pencil className="mr-2 h-4 w-4" />
                                    重命名
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onClick={handleDelete}
                                    className="text-red-600"
                                >
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    删除
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-40">
                    <ContextMenuItem onClick={() => setIsCreatingSubfolder(true)}>
                        <FolderPlus className="mr-2 h-4 w-4" />
                        新建子文件夹
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem onClick={() => setIsEditing(true)}>
                        <Pencil className="mr-2 h-4 w-4" />
                        重命名
                    </ContextMenuItem>
                    <ContextMenuItem onClick={handleDelete} className="text-red-600">
                        <Trash2 className="mr-2 h-4 w-4" />
                        删除
                    </ContextMenuItem>
                </ContextMenuContent>
            </ContextMenu>

            {/* 展开内容 */}
            {isExpanded && (
                <div>
                    {/* 新建子文件夹输入框 */}
                    {isCreatingSubfolder && (
                        <div
                            className="flex items-center gap-1 px-2 py-1"
                            style={{ paddingLeft: `${(level + 1) * 12 + 8}px` }}
                        >
                            <Folder className="h-4 w-4 text-muted-foreground" />
                            <Input
                                value={newFolderName}
                                onChange={(e) => setNewFolderName(e.target.value)}
                                onBlur={() => {
                                    // 只有当没有提交中且输入为空时才关闭
                                    if (!isSubmittingSubfolder && !newFolderName.trim()) setIsCreatingSubfolder(false)
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleCreateSubfolder()
                                    if (e.key === 'Escape') {
                                        setNewFolderName('')
                                        setIsCreatingSubfolder(false)
                                    }
                                }}
                                placeholder="文件夹名称"
                                className="h-6 px-1 text-sm flex-1"
                                autoFocus
                            />
                        </div>
                    )}

                    {/* 子文件夹 */}
                    {folder.children.map((child) => (
                        <FolderNode
                            key={child.id}
                            folder={child}
                            level={level + 1}
                            selectedDocId={selectedDocId}
                            currentFolderId={currentFolderId}
                            onSelectDocument={onSelectDocument}
                            onSelectFolder={onSelectFolder}
                            onRefresh={onRefresh}
                        />
                    ))}

                    {/* 文件夹内的文档 */}
                    {folder.documents.map((doc) => (
                        <DocumentNode
                            key={doc.id}
                            document={doc}
                            level={level + 1}
                            isSelected={selectedDocId === doc.id}
                            onSelect={() => onSelectDocument(doc.id)}
                            onRefresh={onRefresh}
                            folderId={folder.id}
                        />
                    ))}
                </div>
            )}
        </div>
    )
}

// 文档节点组件
function DocumentNode({
    document,
    level = 0,
    isSelected,
    onSelect,
    onRefresh,
    onDragStart,
    onDragEnd,
    folderId,
}: {
    document: DocumentItem
    level?: number
    isSelected: boolean
    onSelect: () => void
    onRefresh: () => void
    onDragStart?: (docId: string) => void
    onDragEnd?: () => void
    folderId?: string | null
}) {
    const isContract = document.docType === 'CONTRACT'
    const [isEditing, setIsEditing] = React.useState(false)
    const [editTitle, setEditTitle] = React.useState(document.title)
    const [dropPosition, setDropPosition] = React.useState<DropPosition>(null)
    const inputRef = React.useRef<HTMLInputElement>(null)
    const nodeRef = React.useRef<HTMLDivElement>(null)

    // 进入编辑模式时自动选中文本
    React.useEffect(() => {
        if (isEditing) {
            // 延迟执行确保 DOM 已渲染
            const timer = setTimeout(() => {
                if (inputRef.current) {
                    inputRef.current.focus()
                    inputRef.current.select()
                }
            }, 0)
            return () => clearTimeout(timer)
        }
    }, [isEditing])

    // 开始编辑
    const startEditing = React.useCallback(() => {
        setEditTitle(document.title)
        setIsEditing(true)
    }, [document.title])

    const handleRename = async () => {
        if (editTitle.trim() && editTitle !== document.title) {
            await renameDoc(document.id, editTitle.trim())
            // 触发事件通知编辑器更新标题
            window.dispatchEvent(new CustomEvent('doc-title-updated', {
                detail: { docId: document.id, title: editTitle.trim() }
            }))
            onRefresh()
        }
        setIsEditing(false)
    }

    const handleDelete = async () => {
        if (confirm(`确定要删除文档 "${document.title || '无标题文档'}" 吗？此操作不可撤销。`)) {
            await deleteDoc(document.id)
            onRefresh()
        }
    }

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()

        const rect = nodeRef.current?.getBoundingClientRect()
        if (rect) {
            const midY = rect.top + rect.height / 2
            if (e.clientY < midY) {
                setDropPosition('before')
            } else {
                setDropPosition('after')
            }
        }
    }

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault()
        setDropPosition(null)
    }

    const handleDrop = async (e: React.DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        const docId = e.dataTransfer.getData('text/plain')
        if (docId && docId !== document.id) {
            // 移动到相同文件夹
            await moveDocToFolder(docId, folderId || null)
            onRefresh()
        }
        setDropPosition(null)
    }

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div
                    ref={nodeRef}
                    tabIndex={0}
                    className={cn(
                        'group relative flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer',
                        'hover:bg-accent/50 transition-colors outline-none focus:ring-2 focus:ring-primary/50',
                        isSelected && 'bg-accent'
                    )}
                    style={{ paddingLeft: `${level * 12 + 24}px` }}
                    onClick={onSelect}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !isEditing) {
                            e.preventDefault()
                            startEditing()
                        }
                    }}
                    draggable
                    onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', document.id)
                        e.dataTransfer.effectAllowed = 'move'
                        onDragStart?.(document.id)
                    }}
                    onDragEnd={() => onDragEnd?.()}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                >
                    {/* 拖拽位置指示器 - 上方 */}
                    {dropPosition === 'before' && (
                        <div className="absolute -top-0.5 left-2 right-2 h-0.5 bg-primary rounded-full" />
                    )}
                    {/* 拖拽位置指示器 - 下方 */}
                    {dropPosition === 'after' && (
                        <div className="absolute -bottom-0.5 left-2 right-2 h-0.5 bg-primary rounded-full" />
                    )}
                    {/* 文档图标 */}
                    {isContract ? (
                        <FileCheck className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    ) : (
                        <FileText className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    )}

                    {/* 文档标题 */}
                    {isEditing ? (
                        <input
                            ref={inputRef}
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onBlur={handleRename}
                            onKeyDown={(e) => {
                                e.stopPropagation()
                                if (e.key === 'Enter') handleRename()
                                if (e.key === 'Escape') {
                                    setEditTitle(document.title)
                                    setIsEditing(false)
                                }
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="h-6 px-1 text-sm flex-1 border rounded bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                    ) : (
                        <span className="flex-1 text-sm truncate">
                            {document.title || '无标题文档'}
                        </span>
                    )}

                    {/* 标签 */}
                    {document.tags.length > 0 && !isEditing && (
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            {document.tags.slice(0, 2).map((tag) => (
                                <Badge key={tag} variant="secondary" className="text-[10px] px-1 py-0">
                                    {tag}
                                </Badge>
                            ))}
                            {document.tags.length > 2 && (
                                <Badge variant="secondary" className="text-[10px] px-1 py-0">
                                    +{document.tags.length - 2}
                                </Badge>
                            )}
                        </div>
                    )}
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-40">
                <ContextMenuItem onClick={() => setIsEditing(true)}>
                    <Pencil className="mr-2 h-4 w-4" />
                    重命名
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem onClick={handleDelete} className="text-red-600">
                    <Trash2 className="mr-2 h-4 w-4" />
                    删除
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    )
}

// 主组件
export function FolderTree({
    folders,
    rootDocuments,
    selectedDocId,
    currentFolderId,
    onSelectDocument,
    onSelectFolder,
    onRefresh,
    onCreateDoc,
}: FolderTreeProps) {
    const [isCreatingFolder, setIsCreatingFolder] = React.useState(false)
    const [newFolderName, setNewFolderName] = React.useState('')
    const [isSubmitting, setIsSubmitting] = React.useState(false)
    const currentContext = useUIStore((state) => state.currentContext)

    const handleCreateFolder = async () => {
        const trimmedName = newFolderName.trim()
        if (trimmedName && !isSubmitting) {
            setIsSubmitting(true)
            try {
                const result = await createFolder(trimmedName)
                if (result.success) {
                    setNewFolderName('')
                    setIsCreatingFolder(false)
                    onRefresh()
                }
            } finally {
                setIsSubmitting(false)
            }
        }
    }

    const handleCreateDoc = async () => {
        if (onCreateDoc) {
            onCreateDoc()
        } else {
            // 根据当前上下文确定 workspaceId
            const workspaceId = currentContext.type === 'PERSONAL'
                ? 'personal'
                : currentContext.workspaceId
            const result = await createDoc(
                '无标题文档',
                undefined,  // projectId
                undefined,  // folderId
                undefined,  // docFolderId
                undefined,  // docType
                workspaceId  // workspaceId
            )
            if (result.success && result.data) {
                onRefresh()
                onSelectDocument(result.data.id)
            }
        }
    }

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div className="py-2 min-h-full">
                    {/* 新建文件夹按钮 */}
                    <div className="px-2 mb-2">
                        {isCreatingFolder ? (
                            <div className="flex items-center gap-1">
                                <Folder className="h-4 w-4 text-muted-foreground" />
                                <Input
                                    value={newFolderName}
                                    onChange={(e) => setNewFolderName(e.target.value)}
                                    onBlur={() => {
                                        // 只有当没有提交中且输入为空时才关闭
                                        if (!isSubmitting && !newFolderName.trim()) setIsCreatingFolder(false)
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault()
                                            handleCreateFolder()
                                        }
                                        if (e.key === 'Escape') {
                                            setNewFolderName('')
                                            setIsCreatingFolder(false)
                                        }
                                    }}
                                    placeholder="文件夹名称"
                                    className="h-7 text-sm flex-1"
                                    autoFocus
                                />
                            </div>
                        ) : (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="w-full justify-start text-muted-foreground hover:text-foreground"
                                onClick={() => setIsCreatingFolder(true)}
                            >
                                <FolderPlus className="h-4 w-4 mr-2" />
                                新建文件夹
                            </Button>
                        )}
                    </div>

                    {/* 文件夹树 */}
                    {folders.map((folder) => (
                        <FolderNode
                            key={folder.id}
                            folder={folder}
                            selectedDocId={selectedDocId}
                            currentFolderId={currentFolderId}
                            onSelectDocument={onSelectDocument}
                            onSelectFolder={onSelectFolder}
                            onRefresh={onRefresh}
                        />
                    ))}

                    {/* 根目录文档 */}
                    {rootDocuments.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-border/40">
                            <div className="px-2 py-1 text-xs text-muted-foreground font-medium">
                                未分类文档
                            </div>
                            {rootDocuments.map((doc) => (
                                <DocumentNode
                                    key={doc.id}
                                    document={doc}
                                    isSelected={selectedDocId === doc.id}
                                    onSelect={() => onSelectDocument(doc.id)}
                                    onRefresh={onRefresh}
                                    folderId={null}
                                />
                            ))}
                        </div>
                    )}

                    {/* 空状态 */}
                    {folders.length === 0 && rootDocuments.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                            <Folder className="h-12 w-12 mb-3 opacity-50" />
                            <p className="text-sm">暂无文档</p>
                        </div>
                    )}
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-48">
                <ContextMenuItem onClick={handleCreateDoc}>
                    <FileText className="mr-2 h-4 w-4" />
                    新建文档
                </ContextMenuItem>
                <ContextMenuItem onClick={() => setIsCreatingFolder(true)}>
                    <FolderPlus className="mr-2 h-4 w-4" />
                    新建文件夹
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    )
}
