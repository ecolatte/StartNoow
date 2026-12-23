'use client'

import * as React from 'react'
import {
    Settings,
    Tag,
    FolderInput,
    X,
    Plus,
    FileText,
    FileCheck,
    Check,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import {
    getFolderTree,
    moveDocumentToFolder,
    updateDocumentTags,
    updateDocumentType,
} from '@/app/actions/folder'

interface DocSettingsPopoverProps {
    documentId: string
    currentFolderId: string | null
    currentTags: string[]
    currentDocType: 'GENERAL' | 'CONTRACT'
    onUpdate?: () => void
}

interface FlatFolder {
    id: string
    name: string
    level: number
}

export function DocSettingsPopover({
    documentId,
    currentFolderId,
    currentTags,
    currentDocType,
    onUpdate,
}: DocSettingsPopoverProps) {
    const [open, setOpen] = React.useState(false)
    const [folders, setFolders] = React.useState<FlatFolder[]>([])
    const [selectedFolderId, setSelectedFolderId] = React.useState<string | null>(currentFolderId)
    const [tags, setTags] = React.useState<string[]>(currentTags)
    const [newTag, setNewTag] = React.useState('')
    const [docType, setDocType] = React.useState<'GENERAL' | 'CONTRACT'>(currentDocType)
    const [loading, setLoading] = React.useState(false)

    // 加载文件夹列表
    React.useEffect(() => {
        if (open) {
            getFolderTree().then(result => {
                if (result.success && result.data) {
                    const flatFolders: FlatFolder[] = []
                    const flatten = (folders: any[], level = 0) => {
                        folders.forEach(folder => {
                            flatFolders.push({
                                id: folder.id,
                                name: folder.name,
                                level,
                            })
                            if (folder.children?.length > 0) {
                                flatten(folder.children, level + 1)
                            }
                        })
                    }
                    flatten(result.data.folders)
                    setFolders(flatFolders)
                }
            })
        }
    }, [open])

    // 同步外部状态
    React.useEffect(() => {
        setSelectedFolderId(currentFolderId)
        setTags(currentTags)
        setDocType(currentDocType)
    }, [currentFolderId, currentTags, currentDocType])

    const handleAddTag = () => {
        const trimmedTag = newTag.trim()
        if (trimmedTag && !tags.includes(trimmedTag)) {
            const newTags = [...tags, trimmedTag]
            setTags(newTags)
            setNewTag('')
            handleSaveTags(newTags)
        }
    }

    const handleRemoveTag = (tagToRemove: string) => {
        const newTags = tags.filter(t => t !== tagToRemove)
        setTags(newTags)
        handleSaveTags(newTags)
    }

    const handleSaveTags = async (newTags: string[]) => {
        setLoading(true)
        try {
            await updateDocumentTags(documentId, newTags)
            onUpdate?.()
        } catch (error) {
            console.error('Failed to update tags:', error)
        } finally {
            setLoading(false)
        }
    }

    const handleFolderChange = async (folderId: string) => {
        const newFolderId = folderId === 'root' ? null : folderId
        setSelectedFolderId(newFolderId)
        setLoading(true)
        try {
            await moveDocumentToFolder(documentId, newFolderId)
            onUpdate?.()
        } catch (error) {
            console.error('Failed to move document:', error)
        } finally {
            setLoading(false)
        }
    }

    const handleDocTypeChange = async (newDocType: 'GENERAL' | 'CONTRACT') => {
        setDocType(newDocType)
        setLoading(true)
        try {
            await updateDocumentType(documentId, newDocType)
            onUpdate?.()
        } catch (error) {
            console.error('Failed to update document type:', error)
        } finally {
            setLoading(false)
        }
    }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                    <Settings className="h-4 w-4" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80" align="end">
                <div className="space-y-4">
                    <div className="font-medium text-sm">文档设置</div>

                    {/* 文档类型 */}
                    <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground flex items-center gap-1">
                            <FileText className="h-3.5 w-3.5" />
                            文档类型
                        </Label>
                        <Select value={docType} onValueChange={(v) => handleDocTypeChange(v as 'GENERAL' | 'CONTRACT')}>
                            <SelectTrigger className="h-9">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="GENERAL">
                                    <div className="flex items-center gap-2">
                                        <FileText className="h-4 w-4" />
                                        普通文档
                                    </div>
                                </SelectItem>
                                <SelectItem value="CONTRACT">
                                    <div className="flex items-center gap-2">
                                        <FileCheck className="h-4 w-4 text-muted-foreground" />
                                        合同文档
                                    </div>
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {/* 文件夹 */}
                    <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground flex items-center gap-1">
                            <FolderInput className="h-3.5 w-3.5" />
                            所在文件夹
                        </Label>
                        <Select
                            value={selectedFolderId || 'root'}
                            onValueChange={handleFolderChange}
                        >
                            <SelectTrigger className="h-9">
                                <SelectValue placeholder="选择文件夹" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="root">
                                    <span className="text-muted-foreground">根目录</span>
                                </SelectItem>
                                {folders.map(folder => (
                                    <SelectItem key={folder.id} value={folder.id}>
                                        <span style={{ paddingLeft: `${folder.level * 12}px` }}>
                                            {folder.name}
                                        </span>
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* 标签 */}
                    <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground flex items-center gap-1">
                            <Tag className="h-3.5 w-3.5" />
                            标签
                        </Label>
                        <div className="flex flex-wrap gap-1.5 min-h-[28px]">
                            {tags.map(tag => (
                                <Badge
                                    key={tag}
                                    variant="secondary"
                                    className="text-xs px-2 py-0.5 flex items-center gap-1"
                                >
                                    #{tag}
                                    <button
                                        onClick={() => handleRemoveTag(tag)}
                                        className="hover:text-destructive"
                                    >
                                        <X className="h-3 w-3" />
                                    </button>
                                </Badge>
                            ))}
                            {tags.length === 0 && (
                                <span className="text-xs text-muted-foreground">暂无标签</span>
                            )}
                        </div>
                        <div className="flex gap-2">
                            <Input
                                value={newTag}
                                onChange={(e) => setNewTag(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault()
                                        handleAddTag()
                                    }
                                }}
                                placeholder="输入标签名称"
                                className="h-8 text-sm"
                            />
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={handleAddTag}
                                disabled={!newTag.trim()}
                                className="h-8"
                            >
                                <Plus className="h-3.5 w-3.5" />
                            </Button>
                        </div>
                        <div className="text-xs text-muted-foreground">
                            常用标签:
                            <span className="inline-flex gap-1 ml-1">
                                {['合同', '项目A', '重要', '待审核'].map(tag => (
                                    <button
                                        key={tag}
                                        onClick={() => {
                                            if (!tags.includes(tag)) {
                                                const newTags = [...tags, tag]
                                                setTags(newTags)
                                                handleSaveTags(newTags)
                                            }
                                        }}
                                        className="text-primary hover:underline"
                                        disabled={tags.includes(tag)}
                                    >
                                        #{tag}
                                    </button>
                                ))}
                            </span>
                        </div>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    )
}
