'use client'

import React, { useEffect, useState, useRef, useCallback } from 'react'
import { Editor } from '@tiptap/react'
import { NodeSelection } from '@tiptap/pm/state'
import {
    Copy,
    Scissors,
    Clipboard,
    Sparkles,
    Languages,
    FileText,
    Minimize2,
    Trash2,
    Plus,
    Minus,
    Eraser,
    Edit,
    Download,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { appToast } from '@/lib/app-toast'

interface EditorContextMenuProps {
    editor: Editor | null
    onAICommand?: (command: string, text: string) => void
    onEditTask?: (taskId: string) => void  // 新增：编辑任务回调
}

type MenuItem = {
    label: string
    icon: React.ElementType
    action: () => void
    disabled?: boolean
    shortcut?: string
    danger?: boolean
}

type MenuGroup = {
    title?: string
    items: MenuItem[]
}

const clipboardSupports = (mimeType: string) => {
    if (typeof ClipboardItem === 'undefined') return false
    if (typeof ClipboardItem.supports !== 'function') return mimeType === 'image/png'

    return ClipboardItem.supports(mimeType)
}

const convertImageBlobToPng = async (blob: Blob) => {
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height

    const context = canvas.getContext('2d')
    if (!context) {
        bitmap.close()
        throw new Error('Unable to create image canvas context')
    }

    context.drawImage(bitmap, 0, 0)
    bitmap.close()

    return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((pngBlob) => {
            if (pngBlob) {
                resolve(pngBlob)
            } else {
                reject(new Error('Unable to convert image to PNG'))
            }
        }, 'image/png')
    })
}

const getClipboardImageBlob = async (blob: Blob) => {
    if (blob.type && clipboardSupports(blob.type)) {
        return {
            blob,
            type: blob.type,
        }
    }

    if (clipboardSupports('image/png')) {
        const pngBlob = blob.type === 'image/png' ? blob : await convertImageBlobToPng(blob)
        return {
            blob: pngBlob,
            type: 'image/png',
        }
    }

    return null
}

const getClipboardImageFromUrl = async (src: string) => {
    const response = await fetch(`/api/image-proxy?url=${encodeURIComponent(src)}`)
    if (!response.ok) {
        throw new Error(`Image request failed with ${response.status}`)
    }

    const blob = await response.blob()
    const clipboardImage = await getClipboardImageBlob(blob)
    if (!clipboardImage) {
        throw new Error(`Unsupported clipboard image type: ${blob.type || 'unknown'}`)
    }

    return clipboardImage.blob
}

const buildImageHtml = (src: string) => {
    const img = document.createElement('img')
    img.src = src
    return img.outerHTML
}

export function EditorContextMenu({ editor, onAICommand, onEditTask }: EditorContextMenuProps) {
    const [position, setPosition] = useState<{ x: number; y: number } | null>(null)
    const menuRef = useRef<HTMLDivElement>(null)

    // 记录右键点击的任务信息
    const [clickedTaskInfo, setClickedTaskInfo] = useState<{ id: string; label: string } | null>(null)
    const [clickedImageInfo, setClickedImageInfo] = useState<{ src: string; pos: number } | null>(null)

    // 用于调整菜单位置，防止溢出
    const [adjustedPosition, setAdjustedPosition] = useState<{ x: number; y: number } | null>(null)

    const closeMenu = useCallback(() => {
        setPosition(null)
        setAdjustedPosition(null)
        setClickedTaskInfo(null)
        setClickedImageInfo(null)
    }, [])

    const downloadImage = useCallback(async (src: string) => {
        const url = new URL(src, window.location.href)
        const fileName = url.pathname.split('/').pop() || 'image'

        try {
            const response = await fetch(url.toString())
            const blob = await response.blob()
            const objectUrl = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = objectUrl
            link.download = fileName
            document.body.appendChild(link)
            link.click()
            link.remove()
            URL.revokeObjectURL(objectUrl)
        } catch (error) {
            console.error('Image download failed, falling back to direct link:', error)
            const link = document.createElement('a')
            link.href = url.toString()
            link.download = fileName
            link.target = '_blank'
            link.rel = 'noopener noreferrer'
            document.body.appendChild(link)
            link.click()
            link.remove()
        }
    }, [])

    const copyImage = useCallback(async (src: string) => {
        const url = new URL(src, window.location.href)

        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
            appToast.error('当前浏览器不支持复制图片')
            return false
        }

        try {
            const pngBlobPromise = getClipboardImageFromUrl(url.toString())

            await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': pngBlobPromise })
            ])
            appToast.success('图片已复制')
            return true
        } catch (error) {
            console.error('Image copy failed, falling back to image HTML:', error)

            try {
                const htmlBlob = new Blob([buildImageHtml(url.toString())], { type: 'text/html' })
                await navigator.clipboard.write([
                    new ClipboardItem({ 'text/html': htmlBlob })
                ])
                appToast.success('图片已复制')
                return true
            } catch (fallbackError) {
                console.error('Image HTML copy failed:', fallbackError)
                appToast.error('复制图片失败')
                return false
            }
        }
    }, [])

    useEffect(() => {
        if (!editor) return

        const handleContextMenu = (e: MouseEvent) => {
            // 检查是否在编辑器区域内
            const editorDom = editor.view.dom
            if (!editorDom.contains(e.target as Node)) return

            e.preventDefault()

            // 检测是否右键点击了任务 mention
            const target = e.target as HTMLElement
            const mentionEl = target.closest('.mention[data-type="task"]')
            const imageEl = target.closest('img')
            if (mentionEl) {
                const taskId = mentionEl.getAttribute('data-id')
                const taskLabel = mentionEl.getAttribute('data-label')
                if (taskId) {
                    setClickedTaskInfo({ id: taskId, label: taskLabel || '' })
                }
            } else {
                setClickedTaskInfo(null)
            }

            if (imageEl instanceof HTMLImageElement && editor.view.dom.contains(imageEl)) {
                try {
                    const pos = editor.view.posAtDOM(imageEl, 0)
                    setClickedImageInfo({ src: imageEl.src, pos })

                    const tr = editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos))
                    editor.view.dispatch(tr)
                } catch (error) {
                    console.error('Failed to resolve image position from context menu target:', error)
                    setClickedImageInfo({ src: imageEl.src, pos: -1 })
                }
            } else {
                setClickedImageInfo(null)
            }

            const { clientX, clientY } = e
            // 先设置原始位置，稍后调整
            setPosition({ x: clientX, y: clientY })
            setAdjustedPosition(null)
        }

        // 监听全局点击以关闭菜单
        const handleClick = () => closeMenu()
        const handleKeyDown = () => closeMenu()

        // 添加事件监听
        editor.view.dom.addEventListener('contextmenu', handleContextMenu)
        window.addEventListener('click', handleClick)
        window.addEventListener('keydown', handleKeyDown) // 按键关闭菜单

        return () => {
            editor.view.dom.removeEventListener('contextmenu', handleContextMenu)
            window.removeEventListener('click', handleClick)
            window.removeEventListener('keydown', handleKeyDown)
        }
    }, [closeMenu, editor])

    // 菜单渲染后，测量实际高度并调整位置
    useEffect(() => {
        if (!position || !menuRef.current) return

        // 使用 requestAnimationFrame 确保 DOM 已渲染
        requestAnimationFrame(() => {
            if (!menuRef.current) return

            const rect = menuRef.current.getBoundingClientRect()
            const menuHeight = rect.height
            const menuWidth = rect.width
            const viewportHeight = window.innerHeight
            const viewportWidth = window.innerWidth

            let x = position.x
            let y = position.y

            // 检查右边界
            if (position.x + menuWidth > viewportWidth) {
                x = Math.max(10, viewportWidth - menuWidth - 10)
            }

            // 检查底部边界 - 如果菜单会超出视口，向上偏移
            if (position.y + menuHeight > viewportHeight) {
                y = Math.max(10, viewportHeight - menuHeight - 10)
            }

            setAdjustedPosition({ x, y })
        })
    }, [position])

    if (!position || !editor) return null

    // 获取上下文状态
    const { from, to } = editor.state.selection
    const hasSelection = from !== to
    const selectedText = editor.state.doc.textBetween(from, to, ' ')
    const isImageSelected = editor.isActive('image') || Boolean(clickedImageInfo)
    const isTableSelected = editor.isActive('table')
    const selectedImageSrc = clickedImageInfo?.src || editor.getAttributes('image').src

    // Helper for AI
    const runAICommand = (command: string, text: string) => {
        onAICommand?.(command, text)
    }

    // 构建菜单项
    const groups: MenuGroup[] = []

    // 0. Task Operations (当右键点击任务 mention 时)
    if (clickedTaskInfo && onEditTask) {
        groups.push({
            title: '任务操作',
            items: [
                {
                    label: '编辑任务',
                    icon: Edit,
                    action: () => onEditTask(clickedTaskInfo.id),
                },
            ],
        })
    }

    // 1. AI Assistant Group (仅当有文本选中时显示)
    if (hasSelection && !isImageSelected) {
        groups.push({
            title: 'AI 助手',
            items: [
                {
                    label: '智能润色',
                    icon: Sparkles,
                    action: () => runAICommand('polish', selectedText),
                },
                {
                    label: '内容扩写',
                    icon: FileText,
                    action: () => runAICommand('expand', selectedText),
                },
                {
                    label: '精简内容',
                    icon: Minimize2,
                    action: () => runAICommand('shorten', selectedText),
                },
                {
                    label: '翻译成英文',
                    icon: Languages,
                    action: () => runAICommand('translate', selectedText),
                },
            ],
        })
    }

    // 2. Clipboard Group
    groups.push({
        items: [
            {
                label: '剪切',
                icon: Scissors,
                shortcut: 'Cmd+X',
                action: async () => {
                    if (isImageSelected && selectedImageSrc) {
                        const didCopy = await copyImage(selectedImageSrc)
                        if (didCopy) {
                            if (clickedImageInfo && clickedImageInfo.pos >= 0) {
                                const tr = editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, clickedImageInfo.pos))
                                editor.view.dispatch(tr)
                            }
                            editor.commands.deleteSelection()
                        }
                        return
                    }

                    if (hasSelection && selectedText) {
                        await navigator.clipboard.writeText(selectedText)
                        editor.commands.deleteSelection()
                    }
                },
                disabled: isImageSelected ? !selectedImageSrc : !hasSelection,
            },
            {
                label: '复制',
                icon: Copy,
                shortcut: 'Cmd+C',
                action: () => {
                    if (isImageSelected && selectedImageSrc) {
                        void copyImage(selectedImageSrc)
                        return
                    }

                    if (hasSelection && selectedText) {
                        void navigator.clipboard.writeText(selectedText)
                    }
                },
                disabled: isImageSelected ? !selectedImageSrc : !hasSelection,
            },
            {
                label: '粘贴',
                icon: Clipboard,
                shortcut: 'Cmd+V',
                action: async () => {
                    try {
                        const text = await navigator.clipboard.readText()
                        if (text) editor.commands.insertContent(text)
                    } catch (e) {
                        console.error('Paste failed', e)
                        // Fallback or user alert could go here
                    }
                },
            },
        ],
    })

    // 3. Image Operations
    if (isImageSelected) {
        groups.push({
            title: '图片操作',
            items: [
                {
                    label: '复制图片',
                    icon: Copy,
                    action: () => {
                        if (selectedImageSrc) {
                            void copyImage(selectedImageSrc)
                        }
                    },
                    disabled: !selectedImageSrc,
                },
                {
                    label: '下载图片',
                    icon: Download,
                    action: () => {
                        if (selectedImageSrc) {
                            void downloadImage(selectedImageSrc)
                        }
                    },
                },
                {
                    label: '删除图片',
                    icon: Trash2,
                    danger: true,
                    action: () => {
                        if (clickedImageInfo && clickedImageInfo.pos >= 0) {
                            const tr = editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, clickedImageInfo.pos))
                            editor.view.dispatch(tr)
                        }
                        editor.commands.deleteSelection()
                    },
                },
            ],
        })
    }

    // 4. Table Operations
    if (isTableSelected) {
        groups.push({
            title: '表格操作',
            items: [
                {
                    label: '添加行 (上方)',
                    icon: Plus,
                    action: () => editor.commands.addRowBefore(),
                },
                {
                    label: '添加行 (下方)',
                    icon: Plus,
                    action: () => editor.commands.addRowAfter(),
                },
                {
                    label: '添加列 (左侧)',
                    icon: Plus,
                    action: () => editor.commands.addColumnBefore(),
                },
                {
                    label: '添加列 (右侧)',
                    icon: Plus,
                    action: () => editor.commands.addColumnAfter(),
                },
                {
                    label: '删除行',
                    icon: Minus,
                    danger: true,
                    action: () => editor.commands.deleteRow(),
                },
                {
                    label: '删除列',
                    icon: Minus,
                    danger: true,
                    action: () => editor.commands.deleteColumn(),
                },
                {
                    label: '删除表格',
                    icon: Trash2,
                    danger: true,
                    action: () => editor.commands.deleteTable(),
                },
            ],
        })
    }

    // 5. General Clear Format (always useful)
    if (hasSelection) {
        groups.push({
            items: [{
                label: '清除格式',
                icon: Eraser,
                action: () => editor.commands.unsetAllMarks(),
            }]
        })
    }


    // 渲染菜单 - 使用调整后的位置
    const displayPosition = adjustedPosition || position

    return (
        <div
            ref={menuRef}
            className="fixed z-[99999] min-w-[220px] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 slide-in-from-left-0 slide-in-from-top-0"
            style={{
                left: displayPosition.x,
                top: displayPosition.y,
                // 在调整位置前隐藏菜单，避免闪烁
                visibility: adjustedPosition ? 'visible' : 'hidden',
            }}
        >
            {groups.map((group, groupIndex) => (
                <div key={groupIndex} className={cn(groupIndex > 0 && "border-t border-border mt-1 pt-1")}>
                    {group.title && (
                        <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                            {group.title}
                        </div>
                    )}
                    {group.items.map((item, itemIndex) => (
                        <button
                            key={itemIndex}
                            onClick={() => {
                                item.action()
                                closeMenu()
                            }}
                            disabled={item.disabled}
                            className={cn(
                                "relative flex w-full cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
                                item.danger && "text-destructive hover:text-destructive hover:bg-destructive/10"
                            )}
                        >
                            <item.icon className="mr-2 h-4 w-4" />
                            <span className="flex-1 text-left">{item.label}</span>
                            {item.shortcut && (
                                <span className="ml-auto text-xs tracking-widest text-muted-foreground">
                                    {item.shortcut}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            ))}
        </div>
    )
}
