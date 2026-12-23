'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FileText, Clock, MoreHorizontal, FolderOpen, Trash2, Copy, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { deleteDoc } from '@/app/actions/doc'

interface DocCardProps {
    doc: {
        id: string
        title: string
        updatedAt: Date | string
        project?: { name: string } | null
        author?: { name?: string; email?: string } | null
    }
}

function formatDate(date: Date | string) {
    const d = new Date(date)
    const now = new Date()
    const diffMs = now.getTime() - d.getTime()
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

    if (diffDays === 0) {
        return '今天'
    } else if (diffDays === 1) {
        return '昨天'
    } else if (diffDays < 7) {
        return `${diffDays}天前`
    } else {
        return d.toLocaleDateString('zh-CN', {
            month: 'short',
            day: 'numeric',
        })
    }
}

export function DocCard({ doc }: DocCardProps) {
    const router = useRouter()
    const [isDeleting, setIsDeleting] = useState(false)

    const handleDelete = async (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()

        const confirmed = window.confirm(`确定要删除文档「${doc.title || '无标题文档'}」吗？此操作不可撤销。`)
        if (!confirmed) return

        setIsDeleting(true)
        try {
            const result = await deleteDoc(doc.id)
            if (result.success) {
                router.refresh()
            } else {
                toast.error('删除失败: ' + result.error)
            }
        } catch (error) {
            toast.error('删除失败，请重试')
        } finally {
            setIsDeleting(false)
        }
    }

    return (
        <Card className="group relative transition-shadow hover:shadow-md">
            <Link href={`/docs/${doc.id}`} className="absolute inset-0 z-10" />
            <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                        <FileText className="h-5 w-5 text-muted-foreground" />
                        <CardTitle className="text-base font-medium line-clamp-1">
                            {doc.title || '无标题文档'}
                        </CardTitle>
                    </div>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                className="relative z-20 h-8 w-8 opacity-0 group-hover:opacity-100"
                                onClick={(e) => e.preventDefault()}
                            >
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="z-30">
                            <DropdownMenuItem onClick={(e) => e.stopPropagation()}>
                                <Pencil className="mr-2 h-4 w-4" />
                                重命名
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={(e) => e.stopPropagation()}>
                                <Copy className="mr-2 h-4 w-4" />
                                复制
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={handleDelete}
                                disabled={isDeleting}
                            >
                                <Trash2 className="mr-2 h-4 w-4" />
                                {isDeleting ? '删除中...' : '删除'}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
                {doc.project && (
                    <CardDescription className="flex items-center gap-1">
                        <FolderOpen className="h-3 w-3" />
                        {doc.project.name}
                    </CardDescription>
                )}
            </CardHeader>
            <CardContent>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        <span>{formatDate(doc.updatedAt)}</span>
                    </div>
                    {doc.author && (
                        <span>{doc.author.name || doc.author.email}</span>
                    )}
                </div>
            </CardContent>
        </Card>
    )
}
