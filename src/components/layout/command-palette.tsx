'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
    Search,
    Plus,
    FileText,
    FolderKanban,
    Users,
    Settings,
    LayoutDashboard,
    Wallet,
    ListTodo,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
    Dialog,
    DialogContent,
    DialogTitle,
} from '@/components/ui/dialog'
import { VisuallyHidden } from '@radix-ui/react-visually-hidden'
import { Input } from '@/components/ui/input'

interface CommandItem {
    id: string
    label: string
    icon: React.ElementType
    shortcut?: string
    action: () => void
    category: 'navigation' | 'create' | 'search'
}

interface CommandPaletteProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onCreateTask?: () => void
    onCreateProject?: () => void
    onCreateDocument?: () => void
}

export function CommandPalette({
    open,
    onOpenChange,
    onCreateTask,
    onCreateProject,
    onCreateDocument,
}: CommandPaletteProps) {
    const router = useRouter()
    const [search, setSearch] = React.useState('')
    const [selectedIndex, setSelectedIndex] = React.useState(0)
    const inputRef = React.useRef<HTMLInputElement>(null)

    const commands: CommandItem[] = React.useMemo(() => [
        // 创建
        {
            id: 'create-task',
            label: '新建任务',
            icon: ListTodo,
            shortcut: 'T',
            action: () => {
                onOpenChange(false)
                onCreateTask?.()
            },
            category: 'create',
        },
        {
            id: 'create-project',
            label: '新建项目',
            icon: FolderKanban,
            shortcut: 'P',
            action: () => {
                onOpenChange(false)
                onCreateProject?.()
            },
            category: 'create',
        },
        {
            id: 'create-document',
            label: '新建文档',
            icon: FileText,
            shortcut: 'D',
            action: () => {
                onOpenChange(false)
                onCreateDocument?.()
            },
            category: 'create',
        },
        // 导航
        {
            id: 'nav-dashboard',
            label: '仪表盘',
            icon: LayoutDashboard,
            action: () => {
                onOpenChange(false)
                router.push('/dashboard')
            },
            category: 'navigation',
        },
        {
            id: 'nav-projects',
            label: '项目',
            icon: FolderKanban,
            action: () => {
                onOpenChange(false)
                router.push('/dashboard/projects')
            },
            category: 'navigation',
        },
        {
            id: 'nav-documents',
            label: '文档',
            icon: FileText,
            action: () => {
                onOpenChange(false)
                router.push('/dashboard/documents')
            },
            category: 'navigation',
        },
        {
            id: 'nav-team',
            label: '团队',
            icon: Users,
            action: () => {
                onOpenChange(false)
                router.push('/dashboard/team')
            },
            category: 'navigation',
        },
        {
            id: 'nav-settings',
            label: '设置',
            icon: Settings,
            action: () => {
                onOpenChange(false)
                router.push('/dashboard/settings')
            },
            category: 'navigation',
        },
    ], [router, onOpenChange, onCreateTask, onCreateProject, onCreateDocument])

    const filteredCommands = React.useMemo(() => {
        if (!search) return commands
        const lower = search.toLowerCase()
        return commands.filter(cmd =>
            cmd.label.toLowerCase().includes(lower)
        )
    }, [commands, search])

    // 按类别分组
    const groupedCommands = React.useMemo(() => {
        const groups: Record<string, CommandItem[]> = {
            create: [],
            navigation: [],
            search: [],
        }
        filteredCommands.forEach(cmd => {
            groups[cmd.category].push(cmd)
        })
        return groups
    }, [filteredCommands])

    // 重置选中索引
    React.useEffect(() => {
        setSelectedIndex(0)
    }, [search])

    // 重置搜索
    React.useEffect(() => {
        if (open) {
            setSearch('')
            setSelectedIndex(0)
            setTimeout(() => inputRef.current?.focus(), 0)
        }
    }, [open])

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault()
            setSelectedIndex(i => Math.min(i + 1, filteredCommands.length - 1))
        } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setSelectedIndex(i => Math.max(i - 1, 0))
        } else if (e.key === 'Enter') {
            e.preventDefault()
            filteredCommands[selectedIndex]?.action()
        }
    }

    const categoryLabels: Record<string, string> = {
        create: '创建',
        navigation: '导航',
        search: '搜索',
    }

    let currentIndex = 0

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[480px] p-0 gap-0 overflow-hidden" aria-describedby={undefined}>
                <VisuallyHidden>
                    <DialogTitle>命令面板</DialogTitle>
                </VisuallyHidden>
                {/* 搜索框 */}
                <div className="flex items-center gap-2 px-3 border-b">
                    <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                    <Input
                        ref={inputRef}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="搜索命令..."
                        className="border-0 focus-visible:ring-0 h-12"
                    />
                </div>

                {/* 命令列表 */}
                <div className="max-h-[320px] overflow-y-auto py-2">
                    {Object.entries(groupedCommands).map(([category, items]) => {
                        if (items.length === 0) return null

                        return (
                            <div key={category}>
                                <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
                                    {categoryLabels[category]}
                                </div>
                                {items.map((cmd) => {
                                    const index = currentIndex++
                                    const Icon = cmd.icon
                                    return (
                                        <button
                                            key={cmd.id}
                                            onClick={cmd.action}
                                            onMouseEnter={() => setSelectedIndex(index)}
                                            className={cn(
                                                'w-full flex items-center gap-3 px-3 py-2 text-sm',
                                                'transition-colors',
                                                selectedIndex === index
                                                    ? 'bg-accent text-accent-foreground'
                                                    : 'hover:bg-accent/50'
                                            )}
                                        >
                                            <Icon className="h-4 w-4 text-muted-foreground" />
                                            <span className="flex-1 text-left">{cmd.label}</span>
                                            {cmd.shortcut && (
                                                <kbd className="px-1.5 py-0.5 text-xs bg-muted rounded">
                                                    {cmd.shortcut}
                                                </kbd>
                                            )}
                                        </button>
                                    )
                                })}
                            </div>
                        )
                    })}

                    {filteredCommands.length === 0 && (
                        <div className="px-3 py-8 text-center text-sm text-muted-foreground">
                            未找到匹配的命令
                        </div>
                    )}
                </div>

                {/* 底部提示 */}
                <div className="px-3 py-2 border-t bg-muted/30 flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                        <kbd className="px-1 py-0.5 bg-muted rounded">↑↓</kbd>
                        选择
                    </span>
                    <span className="flex items-center gap-1">
                        <kbd className="px-1 py-0.5 bg-muted rounded">↵</kbd>
                        确认
                    </span>
                    <span className="flex items-center gap-1">
                        <kbd className="px-1 py-0.5 bg-muted rounded">esc</kbd>
                        关闭
                    </span>
                </div>
            </DialogContent>
        </Dialog>
    )
}

// Hook: 全局快捷键
export function useCommandPalette() {
    const [open, setOpen] = React.useState(false)

    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault()
                setOpen(o => !o)
            }
        }

        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [])

    return { open, setOpen }
}
