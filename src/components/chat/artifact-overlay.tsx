'use client'

import * as React from 'react'
import { useState, useEffect, useCallback } from 'react'
import {
    X,
    FileText,
    FolderKanban,
    Table,
    BarChart3,
    Check,
    Edit3,
    ChevronRight,
    ChevronDown,
    GripVertical,
    Loader2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { motion, AnimatePresence } from 'framer-motion'

// ============================================
// Types
// ============================================

interface DocOutlineItem {
    id: string
    title: string
    level: number
    children?: DocOutlineItem[]
}

interface ArtifactData {
    type: 'doc_outline' | 'project_blueprint' | 'data_table' | 'chart' | 'risk_report' | 'research_report' | string
    data: any
    title?: string
    autoClose?: boolean  // 是否在 AI 操作完成后自动关闭
    autoCloseDelay?: number  // 自动关闭延迟（毫秒）
}

// ============================================
// Outline Tree Component
// ============================================

function OutlineTreeItem({
    item,
    onEdit,
}: {
    item: DocOutlineItem
    onEdit?: (id: string, newTitle: string) => void
}) {
    const [expanded, setExpanded] = useState(true)
    const [isEditing, setIsEditing] = useState(false)
    const [editValue, setEditValue] = useState(item.title)

    const hasChildren = item.children && item.children.length > 0
    const indent = (item.level - 1) * 20

    const handleSave = () => {
        onEdit?.(item.id, editValue)
        setIsEditing(false)
    }

    return (
        <div>
            <div
                className={cn(
                    "flex items-center gap-2 py-2 px-3 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/50 group cursor-pointer",
                    "transition-all duration-200"
                )}
                style={{ paddingLeft: `${indent + 12}px` }}
            >
                {/* Drag Handle */}
                <GripVertical className="h-4 w-4 text-slate-300 dark:text-slate-600 opacity-0 group-hover:opacity-100 cursor-grab" />

                {/* Expand/Collapse */}
                {hasChildren ? (
                    <button
                        onClick={() => setExpanded(!expanded)}
                        className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors"
                    >
                        {expanded ? (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                        ) : (
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                        )}
                    </button>
                ) : (
                    <div className="w-6" />
                )}

                {/* Level Indicator */}
                <div className={cn(
                    "w-6 h-6 rounded-md flex items-center justify-center text-xs font-semibold",
                    item.level === 1 && "bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-400",
                    item.level === 2 && "bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400",
                    item.level >= 3 && "bg-slate-100 dark:bg-slate-800 text-slate-500"
                )}>
                    H{item.level}
                </div>

                {/* Title */}
                {isEditing ? (
                    <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={handleSave}
                        onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                        className="flex-1 px-3 py-1 text-sm bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-600 rounded-md focus:outline-none focus:ring-2 focus:ring-violet-500/50"
                        autoFocus
                    />
                ) : (
                    <span
                        className="flex-1 text-sm text-slate-700 dark:text-slate-300 truncate"
                        onDoubleClick={() => setIsEditing(true)}
                    >
                        {item.title}
                    </span>
                )}

                {/* Actions */}
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                        onClick={() => setIsEditing(true)}
                        className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors"
                    >
                        <Edit3 className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                </div>
            </div>

            {/* Children */}
            <AnimatePresence>
                {expanded && hasChildren && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                    >
                        {item.children!.map((child) => (
                            <OutlineTreeItem
                                key={child.id}
                                item={child}
                                onEdit={onEdit}
                            />
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}

// ============================================
// Doc Outline Viewer
// ============================================

function DocOutlineViewer({
    data,
    title,
    onConfirm,
    onCancel,
}: {
    data: DocOutlineItem[]
    title?: string
    onConfirm?: (data: DocOutlineItem[]) => void
    onCancel?: () => void
}) {
    const [outline, setOutline] = useState<DocOutlineItem[]>(data)

    const handleEdit = (id: string, newTitle: string) => {
        const updateItem = (items: DocOutlineItem[]): DocOutlineItem[] => {
            return items.map((item) => {
                if (item.id === id) {
                    return { ...item, title: newTitle }
                }
                if (item.children) {
                    return { ...item, children: updateItem(item.children) }
                }
                return item
            })
        }
        setOutline(updateItem(outline))
    }

    return (
        <div className="flex flex-col h-full">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/30">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-lg shadow-violet-500/20">
                        <FileText className="h-5 w-5 text-white" />
                    </div>
                    <div>
                        <h2 className="font-semibold text-lg text-slate-800 dark:text-slate-200">
                            {title || '文档大纲'}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            双击标题可编辑 · 拖拽可调整顺序
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    <Button variant="ghost" size="sm" onClick={onCancel} className="text-slate-500">
                        取消
                    </Button>
                    <Button
                        size="sm"
                        onClick={() => onConfirm?.(outline)}
                        className="bg-gradient-to-r from-violet-500 to-purple-600 hover:from-violet-600 hover:to-purple-700 text-white shadow-lg shadow-violet-500/25"
                    >
                        <Check className="h-4 w-4 mr-1.5" />
                        确认
                    </Button>
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-auto p-4">
                <div className="max-w-3xl mx-auto">
                    {outline.map((item) => (
                        <OutlineTreeItem
                            key={item.id}
                            item={item}
                            onEdit={handleEdit}
                        />
                    ))}
                </div>
            </div>
        </div>
    )
}

// ============================================
// Generic Content Viewer
// ============================================

function GenericContentViewer({
    type,
    data,
    title,
    icon: Icon,
    iconColor,
    onClose,
}: {
    type: string
    data: any
    title?: string
    icon: React.ElementType
    iconColor: string
    onClose?: () => void
}) {
    return (
        <div className="flex flex-col h-full">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/30">
                <div className="flex items-center gap-3">
                    <div className={cn(
                        "w-10 h-10 rounded-xl flex items-center justify-center shadow-lg",
                        iconColor
                    )}>
                        <Icon className="h-5 w-5 text-white" />
                    </div>
                    <h2 className="font-semibold text-lg text-slate-800 dark:text-slate-200">
                        {title || type}
                    </h2>
                </div>
                <Button variant="ghost" size="sm" onClick={onClose} className="text-slate-500">
                    关闭
                </Button>
            </div>

            {/* Content */}
            <div className="flex-1 p-6 overflow-auto">
                <div className="max-w-4xl mx-auto">
                    <pre className="text-sm text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200/50 dark:border-slate-700/50 overflow-auto">
                        {JSON.stringify(data, null, 2)}
                    </pre>
                </div>
            </div>
        </div>
    )
}

// ============================================
// Main Artifact Overlay
// ============================================

export function ArtifactOverlay() {
    const [artifact, setArtifact] = useState<ArtifactData | null>(null)
    const [isOpen, setIsOpen] = useState(false)
    const [isClosing, setIsClosing] = useState(false)

    // 监听打开事件
    useEffect(() => {
        const handleOpenArtifact = (event: CustomEvent<ArtifactData>) => {
            const { type } = event.detail

            // 过滤掉已由 Workbench Tab 处理的类型
            if (type === 'risk_report' || type === 'research_report') {
                console.log('[ArtifactOverlay] Ignoring type handled by Workbench:', type)
                return
            }

            console.log('[ArtifactOverlay] Opening artifact:', type)
            setArtifact(event.detail)
            setIsOpen(true)
            setIsClosing(false)
        }

        window.addEventListener('ai-open-artifact', handleOpenArtifact as EventListener)
        return () => {
            window.removeEventListener('ai-open-artifact', handleOpenArtifact as EventListener)
        }
    }, [])

    // 监听 AI 操作完成事件，自动关闭
    useEffect(() => {
        const handleAIComplete = () => {
            if (isOpen && artifact?.autoClose !== false) {
                // 延迟关闭，让用户看到结果
                const delay = artifact?.autoCloseDelay ?? 1500
                setTimeout(() => {
                    handleClose()
                }, delay)
            }
        }

        window.addEventListener('ai-operation-complete', handleAIComplete)
        return () => {
            window.removeEventListener('ai-operation-complete', handleAIComplete)
        }
    }, [isOpen, artifact])

    // ESC 键关闭
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isOpen) {
                handleClose()
            }
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [isOpen])

    const handleClose = useCallback(() => {
        setIsClosing(true)
        setTimeout(() => {
            setIsOpen(false)
            setArtifact(null)
            setIsClosing(false)
        }, 200)
    }, [])

    const handleConfirm = useCallback((data: any) => {
        // 发送确认事件
        window.dispatchEvent(new CustomEvent('ai-artifact-confirmed', {
            detail: { type: artifact?.type, data }
        }))
        handleClose()
    }, [artifact, handleClose])

    const getIconConfig = () => {
        switch (artifact?.type) {
            case 'doc_outline':
                return { icon: FileText, color: 'bg-gradient-to-br from-violet-500 to-purple-600 shadow-violet-500/20' }
            case 'project_blueprint':
                return { icon: FolderKanban, color: 'bg-gradient-to-br from-orange-500 to-amber-600 shadow-orange-500/20' }
            case 'data_table':
                return { icon: Table, color: 'bg-gradient-to-br from-blue-500 to-cyan-600 shadow-blue-500/20' }
            case 'chart':
                return { icon: BarChart3, color: 'bg-gradient-to-br from-green-500 to-emerald-600 shadow-green-500/20' }
            default:
                return { icon: FileText, color: 'bg-gradient-to-br from-slate-500 to-slate-600 shadow-slate-500/20' }
        }
    }

    if (!isOpen || !artifact) return null

    const iconConfig = getIconConfig()

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="absolute inset-0 z-50 flex flex-col bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm"
                >
                    {/* 关闭按钮 - 固定在右上角 */}
                    <button
                        onClick={handleClose}
                        className="absolute top-4 right-4 z-10 p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shadow-sm"
                    >
                        <X className="h-5 w-5 text-slate-500" />
                    </button>

                    {/* 内容区域 */}
                    <motion.div
                        initial={{ y: 20, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 20, opacity: 0 }}
                        transition={{ duration: 0.25, delay: 0.05 }}
                        className={cn(
                            "flex-1 flex flex-col overflow-hidden",
                            isClosing && "pointer-events-none"
                        )}
                    >
                        {artifact.type === 'doc_outline' && (
                            <DocOutlineViewer
                                data={artifact.data}
                                title={artifact.title}
                                onConfirm={handleConfirm}
                                onCancel={handleClose}
                            />
                        )}

                        {artifact.type === 'project_blueprint' && (
                            <GenericContentViewer
                                type="project_blueprint"
                                data={artifact.data}
                                title={artifact.title || '项目蓝图'}
                                icon={FolderKanban}
                                iconColor={iconConfig.color}
                                onClose={handleClose}
                            />
                        )}

                        {artifact.type === 'data_table' && (
                            <GenericContentViewer
                                type="data_table"
                                data={artifact.data}
                                title={artifact.title || '数据表格'}
                                icon={Table}
                                iconColor={iconConfig.color}
                                onClose={handleClose}
                            />
                        )}

                        {artifact.type === 'chart' && (
                            <GenericContentViewer
                                type="chart"
                                data={artifact.data}
                                title={artifact.title || '图表'}
                                icon={BarChart3}
                                iconColor={iconConfig.color}
                                onClose={handleClose}
                            />
                        )}

                        {/* 兜底：未知类型 */}
                        {!['doc_outline', 'project_blueprint', 'data_table', 'chart'].includes(artifact.type) && (
                            <GenericContentViewer
                                type={artifact.type}
                                data={artifact.data}
                                title={artifact.title || artifact.type}
                                icon={iconConfig.icon}
                                iconColor={iconConfig.color}
                                onClose={handleClose}
                            />
                        )}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}

export default ArtifactOverlay
