'use client'

import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection, NodeSelection } from '@tiptap/pm/state'

export interface BlockHandleOptions {
    dragHandleWidth: number
}

interface PointerLikeEvent {
    clientX: number
    clientY: number
    target: EventTarget | null
}

const HANDLE_BUTTON_SIZE = 24
const HANDLE_ICON_SIZE = 16
const HANDLE_GAP = 2
const HANDLE_WIDTH = HANDLE_BUTTON_SIZE * 2 + HANDLE_GAP
const HANDLE_CONTENT_OFFSET = 6
const HANDLE_LIST_OFFSET = 10
const HANDLE_ORDERED_LIST_OFFSET = 8

function getEditorShell(view: any): HTMLElement | null {
    return view.dom.closest('[data-editor-shell]') as HTMLElement | null
}

function getBlockHandleLayer(view: any): HTMLElement | null {
    return getEditorShell(view)?.querySelector('[data-editor-block-handle-layer]') as HTMLElement | null
}

function getListHandleOffset(node: any, domNode: HTMLElement) {
    if (node.type.name !== 'listItem' && node.type.name !== 'taskItem') {
        return 0
    }

    const parentList = domNode.closest('ol, ul')
    if (!parentList) {
        return HANDLE_LIST_OFFSET
    }

    return parentList.tagName === 'OL'
        ? HANDLE_LIST_OFFSET + HANDLE_ORDERED_LIST_OFFSET
        : HANDLE_LIST_OFFSET
}

function getEditorGutterWidth(view: any) {
    const shell = getEditorShell(view)
    if (!shell) return 64

    const gutterWidth = parseFloat(getComputedStyle(shell).getPropertyValue('--editor-gutter-width'))
    return Number.isFinite(gutterWidth) && gutterWidth > 0 ? gutterWidth : 64
}

function isBlockHandleDrag(dataTransfer: DataTransfer | null | undefined) {
    if (!dataTransfer) {
        return false
    }

    const types = Array.from(dataTransfer.types ?? [])

    return types.includes('x-editor-instance-id') || types.includes('x-pm-block-content')
}

function isPointerWithinEditorBand(view: any, event: PointerLikeEvent) {
    const editorRect = view.dom.getBoundingClientRect()
    const shellRect = getEditorShell(view)?.getBoundingClientRect() ?? editorRect

    return event.clientX >= shellRect.left &&
        event.clientX <= shellRect.right &&
        event.clientY >= editorRect.top &&
        event.clientY <= editorRect.bottom
}

function getNodeAtPointer(view: any, event: PointerLikeEvent) {
    if (!isPointerWithinEditorBand(view, event)) {
        return null
    }

    const editorRect = view.dom.getBoundingClientRect()
    const editorPaddingLeft = parseInt(getComputedStyle(view.dom).paddingLeft) || 16

    const directMatch = getNodeAtCoords({ left: event.clientX, top: event.clientY }, view)
    if (directMatch) {
        return directMatch
    }

    // 鼠标落在左侧 gutter 或编辑区边缘时，使用一个钳制到正文区域内的虚拟 X 坐标重试
    const minX = editorRect.left + editorPaddingLeft + 10
    const maxX = Math.max(minX, editorRect.right - 10)
    const virtualX = Math.min(Math.max(event.clientX, minX), maxX)

    return getNodeAtCoords({ left: virtualX, top: event.clientY }, view)
}

// 获取当前节点的位置信息
function getNodeAtCoords(coords: { left: number; top: number }, view: any) {
    // 验证坐标是否有效
    if (!Number.isFinite(coords.left) || !Number.isFinite(coords.top)) {
        return null
    }

    try {
        const pos = view.posAtCoords(coords)
        if (!pos) return null

        let node = view.state.doc.nodeAt(pos.pos)
        let nodePos = pos.pos

        // 如果点击的是文本节点，找到其父节点
        if (node && node.isText) {
            const resolved = view.state.doc.resolve(pos.pos)
            nodePos = resolved.before(resolved.depth)
            node = view.state.doc.nodeAt(nodePos)
        }

        // 找到顶层块节点或列表项
        const resolved = view.state.doc.resolve(pos.pos)
        for (let depth = resolved.depth; depth > 0; depth--) {
            const parentNode = resolved.node(depth)

            // 允许 depth=1 的顶层块，或者明确的 listItem/taskItem
            // 这样可以让 Block Handle 附着在列表项上，而不是整个列表上
            const isTopLevelBlock = parentNode.isBlock && depth === 1
            // 注意：检查 node type name 需要此时 schema 已知，这里直接用字符串比较
            const isListBlock = parentNode.type.name === 'listItem' || parentNode.type.name === 'taskItem'

            if (isTopLevelBlock || isListBlock) {
                return {
                    node: parentNode,
                    pos: resolved.before(depth),
                }
            }
        }

        return node ? { node, pos: nodePos } : null
    } catch {
        return null
    }
}

// 创建 Block Handle UI
function createBlockHandleUI(view: any, pos: number, instanceId: string, onAddBlock: () => void) {
    const container = document.createElement('div')
    container.className = 'block-handle-container'
    container.contentEditable = 'false'

    // ... (Add button setup - unchanged)
    const addButton = document.createElement('div')
    addButton.className = 'block-handle-add'
    addButton.style.cssText = `
        display: flex;
        align-items: center;
        justify-content: center;
        width: ${HANDLE_BUTTON_SIZE}px;
        height: ${HANDLE_BUTTON_SIZE}px;
        border-radius: 4px;
        cursor: pointer;
        color: #9ca3af;
        transition: background-color 0.2s;
    `
    addButton.onmouseenter = () => {
        addButton.style.backgroundColor = '#f3f4f6'
        addButton.style.color = '#1f2937'
    }
    addButton.onmouseleave = () => {
        addButton.style.backgroundColor = 'transparent'
        addButton.style.color = '#9ca3af'
    }

    addButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${HANDLE_ICON_SIZE}" height="${HANDLE_ICON_SIZE}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`
    addButton.title = '点击添加块'
    addButton.onclick = (e) => {
        e.preventDefault()
        e.stopPropagation()
        onAddBlock()
    }

    // 拖拽手柄
    const dragHandle = document.createElement('div')
    dragHandle.className = 'block-handle-drag'
    dragHandle.draggable = true
    dragHandle.style.cssText = `
        display: flex;
        align-items: center;
        justify-content: center;
        width: ${HANDLE_BUTTON_SIZE}px;
        height: ${HANDLE_BUTTON_SIZE}px;
        border-radius: 4px;
        cursor: grab;
        color: #9ca3af;
        transition: background-color 0.2s;
    `
    dragHandle.onmouseenter = () => {
        dragHandle.style.backgroundColor = '#f3f4f6'
        dragHandle.style.color = '#1f2937'
    }
    dragHandle.onmouseleave = () => {
        dragHandle.style.backgroundColor = 'transparent'
        dragHandle.style.color = '#9ca3af'
    }

    dragHandle.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${HANDLE_ICON_SIZE}" height="${HANDLE_ICON_SIZE}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="5" r="1"></circle><circle cx="9" cy="12" r="1"></circle><circle cx="9" cy="19" r="1"></circle><circle cx="15" cy="5" r="1"></circle><circle cx="15" cy="12" r="1"></circle><circle cx="15" cy="19" r="1"></circle></svg>`
    dragHandle.title = '拖拽移动'

    // 拖拽事件
    dragHandle.ondragstart = (e) => {
        if (e.dataTransfer) {
            const node = view.state.doc.nodeAt(pos)
            e.dataTransfer.setData('text/plain', String(pos))
            e.dataTransfer.setData('x-editor-instance-id', instanceId)
            if (node) {
                e.dataTransfer.setData('x-pm-block-content', JSON.stringify(node.toJSON()))
            }
            e.dataTransfer.effectAllowed = 'copyMove'

            // 选中当前节点
            const tr = view.state.tr
            const nodeSelection = NodeSelection.create(view.state.doc, pos)
            tr.setSelection(nodeSelection)
            view.dispatch(tr)
        }
    }

    // 点击事件：打开菜单
    dragHandle.onclick = (e) => {
        e.preventDefault()
        e.stopPropagation()

        import('@/lib/events').then(({ emitOpenBlockMenu }) => {
            emitOpenBlockMenu({
                pos,
                dom: container,
                mouseX: e.clientX,
                mouseY: e.clientY
            })
        })
    }

    container.appendChild(addButton)
    container.appendChild(dragHandle)

    return container
}

export const BlockHandle = Extension.create<BlockHandleOptions>({
    name: 'blockHandle',

    addOptions() {
        return {
            dragHandleWidth: 24,
        }
    },

    addProseMirrorPlugins() {
        const editor = this.editor
        let currentHandle: HTMLElement | null = null
        let currentPos: number | null = null
        let dropIndicator: HTMLElement | null = null
        const instanceId = Math.random().toString(36).substring(7) // Generate unique ID for this editor instance

        const removeHandle = () => {
            if (currentHandle) {
                currentHandle.remove()
                currentHandle = null
                currentPos = null
            }
        }

        const removeDropIndicator = () => {
            if (dropIndicator) {
                dropIndicator.remove()
                dropIndicator = null
            }
        }

        const updateHandleFromPointer = (view: any, event: PointerLikeEvent) => {
            const target = event.target as HTMLElement | null

            // 如果鼠标在 handle 上，保留 handle，不进行其他处理
            if (target?.closest('.block-handle-container')) {
                return false
            }

            if (!isPointerWithinEditorBand(view, event)) {
                if (currentHandle) {
                    const handleRect = currentHandle.getBoundingClientRect()
                    const isNearHandle = event.clientX < handleRect.right + 20 &&
                        event.clientY >= handleRect.top - 10 &&
                        event.clientY <= handleRect.bottom + 10
                    if (!isNearHandle) {
                        removeHandle()
                    }
                }
                return false
            }

            // 1. 尝试直接通过鼠标位置获取
            const nodeInfo = getNodeAtPointer(view, event)

            if (!nodeInfo) {
                if (currentHandle) {
                    const handleRect = currentHandle.getBoundingClientRect()
                    const dist = Math.sqrt(
                        Math.pow(event.clientX - (handleRect.left + handleRect.width / 2), 2) +
                        Math.pow(event.clientY - (handleRect.top + handleRect.height / 2), 2)
                    )
                    if (dist > 50) {
                        removeHandle()
                    }
                }
                return false
            }

            const { node, pos } = nodeInfo

            if (currentPos === pos && currentHandle) {
                return false
            }

            removeHandle()
            document.querySelectorAll('.block-handle-container').forEach(el => el.remove())

            let domNode = view.nodeDOM(pos) as HTMLElement

            if (domNode && domNode.nodeType === Node.TEXT_NODE) {
                domNode = domNode.parentElement as HTMLElement
            }

            if (!domNode || !(domNode instanceof HTMLElement)) {
                return false
            }

            const rect = domNode.getBoundingClientRect()
            if (rect.height === 0 || rect.width === 0) return false
            const handleLayer = getBlockHandleLayer(view)
            if (!handleLayer) return false
            const shellRect = getEditorShell(view)?.getBoundingClientRect() ?? rect

            currentHandle = createBlockHandleUI(view, pos, instanceId, () => {
                const endPos = pos + node.nodeSize
                const tr = view.state.tr
                tr.insert(endPos, view.state.schema.nodes.paragraph.create())
                tr.setSelection(TextSelection.create(tr.doc, endPos + 1))
                view.dispatch(tr)
                view.focus()

                setTimeout(() => {
                    editor.commands.insertContent('/')
                }, 10)
            })

            const handleWidth = HANDLE_WIDTH
            const gutterWidth = getEditorGutterWidth(view)
            const contentLeftPos = rect.left - shellRect.left
            const listHandleOffset = getListHandleOffset(node, domNode)
            const listOverflowAllowance = listHandleOffset
            let leftPos = contentLeftPos - handleWidth - HANDLE_CONTENT_OFFSET

            leftPos -= listHandleOffset

            const minLeftPos = Math.max(
                -(handleWidth + HANDLE_CONTENT_OFFSET + listOverflowAllowance),
                contentLeftPos - gutterWidth - listOverflowAllowance
            )
            const maxLeftPos = Math.max(
                minLeftPos,
                Math.min(contentLeftPos - 2, shellRect.width - handleWidth)
            )
            leftPos = Math.max(minLeftPos, Math.min(leftPos, maxLeftPos))

            const style = window.getComputedStyle(domNode)
            const lineHeight = parseFloat(style.lineHeight) || 24
            const paddingTop = parseFloat(style.paddingTop) || 0
            const offset = (lineHeight - 24) / 2 + paddingTop + 1
            const topPos = rect.top - shellRect.top + offset

            currentHandle.style.cssText = `
                position: absolute;
                left: ${leftPos}px;
                top: ${topPos}px;
                width: ${handleWidth}px;
                height: ${HANDLE_BUTTON_SIZE}px;
                display: flex;
                align-items: center;
                gap: ${HANDLE_GAP}px;
                opacity: 0;
                transition: opacity 0.15s ease;
                z-index: 50; 
                pointer-events: auto;
            `

            currentPos = pos
            handleLayer.appendChild(currentHandle)

            requestAnimationFrame(() => {
                if (currentHandle) {
                    currentHandle.style.opacity = '1'
                }
            })

            return false
        }

        const showDropIndicator = (view: any, y: number) => {
            removeDropIndicator()

            const handleLayer = getBlockHandleLayer(view)
            const shellRect = getEditorShell(view)?.getBoundingClientRect()
            if (!handleLayer || !shellRect) return

            dropIndicator = document.createElement('div')
            dropIndicator.className = 'block-drop-indicator'

            const editorRect = view.dom.getBoundingClientRect()
            dropIndicator.style.cssText = `
                position: absolute;
                left: ${editorRect.left - shellRect.left}px;
                width: ${editorRect.width}px;
                height: 2px;
                background: hsl(var(--primary));
                pointer-events: none;
                z-index: 9999;
                top: ${y - shellRect.top}px;
            `

            handleLayer.appendChild(dropIndicator)
        }

        return [
            new Plugin({
                key: new PluginKey('blockHandle'),
                props: {
                    handleDOMEvents: {
                        keydown: () => {
                            removeHandle()
                            return false
                        },
                        mousemove: (view, event) => {
                            return updateHandleFromPointer(view, event)
                        },

                        mouseleave: (view, event) => {
                            const relatedTarget = event.relatedTarget as HTMLElement
                            // 离开编辑器区域时，除非进入了 handle 本身，否则移除 handle
                            if (!relatedTarget?.closest('.block-handle-container')) {
                                removeHandle()
                            }
                            return false
                        },

                        dragover: (view, event) => {
                            if (!isBlockHandleDrag(event.dataTransfer)) {
                                removeDropIndicator()
                                return false
                            }

                            event.preventDefault()
                            const nodeInfo = getNodeAtPointer(view, event)

                            if (nodeInfo) {
                                const domNode = view.nodeDOM(nodeInfo.pos) as HTMLElement
                                if (domNode) {
                                    const rect = domNode.getBoundingClientRect()
                                    const midY = rect.top + rect.height / 2
                                    const insertBefore = event.clientY < midY
                                    showDropIndicator(view, insertBefore ? rect.top : rect.bottom)
                                }
                            }
                            return false
                        },

                        dragleave: () => {
                            removeDropIndicator()
                            return false
                        },

                        drop: (view, event) => {
                            if (!isBlockHandleDrag(event.dataTransfer)) {
                                removeDropIndicator()
                                return false
                            }

                            event.preventDefault()
                            removeDropIndicator()

                            const sourcePos = event.dataTransfer?.getData('text/plain')
                            const sourceInstanceId = event.dataTransfer?.getData('x-editor-instance-id')
                            const sourceContent = event.dataTransfer?.getData('x-pm-block-content')

                            if (!sourcePos) return false

                            const targetInfo = getNodeAtPointer(view, event)
                            if (!targetInfo) return false

                            const isSameEditor = sourceInstanceId === instanceId
                            const sourcePosNum = parseInt(sourcePos, 10)

                            if (isSameEditor) {
                                // 同一个编辑器：执行移动操作 (Move)
                                const sourceNode = view.state.doc.nodeAt(sourcePosNum)
                                if (!sourceNode) return false

                                const domNode = view.nodeDOM(targetInfo.pos) as HTMLElement
                                if (!domNode) return false

                                const rect = domNode.getBoundingClientRect()
                                const insertBefore = event.clientY < rect.top + rect.height / 2
                                let targetPos = insertBefore ? targetInfo.pos : targetInfo.pos + targetInfo.node.nodeSize
                                if (sourcePosNum < targetPos) {
                                    targetPos -= sourceNode.nodeSize
                                }

                                const tr = view.state.tr
                                const nodeToMove = view.state.doc.slice(sourcePosNum, sourcePosNum + sourceNode.nodeSize)
                                tr.delete(sourcePosNum, sourcePosNum + sourceNode.nodeSize)

                                const adjustedTargetPos = sourcePosNum < targetInfo.pos
                                    ? (insertBefore ? targetInfo.pos - sourceNode.nodeSize : targetInfo.pos + targetInfo.node.nodeSize - sourceNode.nodeSize)
                                    : (insertBefore ? targetInfo.pos : targetInfo.pos + targetInfo.node.nodeSize)

                                tr.insert(Math.max(0, adjustedTargetPos), nodeToMove.content)
                                view.dispatch(tr)
                            } else {
                                // 跨编辑器：执行复制操作 (Copy)
                                if (!sourceContent) return false

                                try {
                                    const jsonContent = JSON.parse(sourceContent)
                                    const nodeToInsert = view.state.schema.nodeFromJSON(jsonContent)

                                    const domNode = view.nodeDOM(targetInfo.pos) as HTMLElement
                                    if (!domNode) return false

                                    const rect = domNode.getBoundingClientRect()
                                    const insertBefore = event.clientY < rect.top + rect.height / 2
                                    const targetPos = insertBefore ? targetInfo.pos : targetInfo.pos + targetInfo.node.nodeSize

                                    const tr = view.state.tr
                                    tr.insert(targetPos, nodeToInsert)
                                    view.dispatch(tr)
                                } catch (e) {
                                    console.error('Failed to drop cross-editor content', e)
                                    return false
                                }
                            }

                            return true
                        },
                    },
                },
                view(view) {
                    const handleDocumentMouseMove = (event: MouseEvent) => {
                        updateHandleFromPointer(view, event)
                    }

                    const handleDocumentDragOver = (event: DragEvent) => {
                        if (event.defaultPrevented) {
                            return
                        }

                        if (!isBlockHandleDrag(event.dataTransfer)) {
                            removeDropIndicator()
                            return
                        }

                        const targetInfo = getNodeAtPointer(view, event)
                        if (!targetInfo) {
                            removeDropIndicator()
                            return
                        }

                        event.preventDefault()

                        const domNode = view.nodeDOM(targetInfo.pos) as HTMLElement
                        if (!domNode) {
                            return
                        }

                        const rect = domNode.getBoundingClientRect()
                        const insertBefore = event.clientY < rect.top + rect.height / 2
                        showDropIndicator(view, insertBefore ? rect.top : rect.bottom)
                    }

                    const handleDocumentDrop = (event: DragEvent) => {
                        if (event.defaultPrevented) {
                            return
                        }

                        if (!isBlockHandleDrag(event.dataTransfer)) {
                            removeDropIndicator()
                            return
                        }

                        const targetInfo = getNodeAtPointer(view, event)
                        if (!targetInfo) {
                            return
                        }

                        event.preventDefault()
                        removeDropIndicator()

                        const sourcePos = event.dataTransfer?.getData('text/plain')
                        const sourceInstanceId = event.dataTransfer?.getData('x-editor-instance-id')
                        const sourceContent = event.dataTransfer?.getData('x-pm-block-content')

                        if (!sourcePos) return

                        const isSameEditor = sourceInstanceId === instanceId
                        const sourcePosNum = parseInt(sourcePos, 10)

                        if (isSameEditor) {
                            const sourceNode = view.state.doc.nodeAt(sourcePosNum)
                            if (!sourceNode) return

                            const domNode = view.nodeDOM(targetInfo.pos) as HTMLElement
                            if (!domNode) return

                            const rect = domNode.getBoundingClientRect()
                            const insertBefore = event.clientY < rect.top + rect.height / 2
                            let targetPos = insertBefore ? targetInfo.pos : targetInfo.pos + targetInfo.node.nodeSize
                            if (sourcePosNum < targetPos) {
                                targetPos -= sourceNode.nodeSize
                            }

                            const tr = view.state.tr
                            const nodeToMove = view.state.doc.slice(sourcePosNum, sourcePosNum + sourceNode.nodeSize)
                            tr.delete(sourcePosNum, sourcePosNum + sourceNode.nodeSize)

                            const adjustedTargetPos = sourcePosNum < targetInfo.pos
                                ? (insertBefore ? targetInfo.pos - sourceNode.nodeSize : targetInfo.pos + targetInfo.node.nodeSize - sourceNode.nodeSize)
                                : (insertBefore ? targetInfo.pos : targetInfo.pos + targetInfo.node.nodeSize)

                            tr.insert(Math.max(0, adjustedTargetPos), nodeToMove.content)
                            view.dispatch(tr)
                            return
                        }

                        if (!sourceContent) return

                        try {
                            const jsonContent = JSON.parse(sourceContent)
                            const nodeToInsert = view.state.schema.nodeFromJSON(jsonContent)

                            const domNode = view.nodeDOM(targetInfo.pos) as HTMLElement
                            if (!domNode) return

                            const rect = domNode.getBoundingClientRect()
                            const insertBefore = event.clientY < rect.top + rect.height / 2
                            const targetPos = insertBefore ? targetInfo.pos : targetInfo.pos + targetInfo.node.nodeSize

                            const tr = view.state.tr
                            tr.insert(targetPos, nodeToInsert)
                            view.dispatch(tr)
                        } catch (e) {
                            console.error('Failed to drop cross-editor content', e)
                        }
                    }

                    const handleDocumentDragEnd = () => {
                        removeDropIndicator()
                    }

                    document.addEventListener('mousemove', handleDocumentMouseMove)
                    document.addEventListener('dragover', handleDocumentDragOver)
                    document.addEventListener('drop', handleDocumentDrop)
                    document.addEventListener('dragend', handleDocumentDragEnd)

                    // 初始化时清理任何残留的 DOM 元素
                    return {
                        destroy() {
                            document.removeEventListener('mousemove', handleDocumentMouseMove)
                            document.removeEventListener('dragover', handleDocumentDragOver)
                            document.removeEventListener('drop', handleDocumentDrop)
                            document.removeEventListener('dragend', handleDocumentDragEnd)
                            // 插件销毁时清理所有相关 DOM 元素
                            removeHandle()
                            removeDropIndicator()
                            // 兜底：确保移除所有可能残留的元素
                            document.querySelectorAll('.block-handle-container').forEach(el => el.remove())
                            document.querySelectorAll('.block-drop-indicator').forEach(el => el.remove())
                        }
                    }
                },
            }),
        ]
    },
})

export default BlockHandle
