'use client'

import React, { useEffect, useState, useCallback } from 'react'
import type { Editor } from '@tiptap/react'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { onOpenListMenu, type OpenListMenuEvent } from '@/lib/events'
import { ListRestart, ListTree } from 'lucide-react'

interface ListNumberMenuProps {
    editor: Editor | null
}

type OrderedListContext = {
    listIndex: number
    listNode: ProseMirrorNode
    listPos: number
    parentNode: ProseMirrorNode
}

function getOrderedListStart(node: ProseMirrorNode): number {
    return typeof node.attrs.start === 'number' && node.attrs.start > 0 ? node.attrs.start : 1
}

function getNextOrderedListStart(node: ProseMirrorNode): number {
    return getOrderedListStart(node) + node.childCount
}

function isSkippableBetweenOrderedLists(node: ProseMirrorNode): boolean {
    return node.type.name === 'paragraph'
}

function getOrderedListContext(editor: Editor, targetPos: number): OrderedListContext | null {
    const { state } = editor
    const $pos = state.doc.resolve(targetPos)

    let listItemDepth = -1
    for (let d = $pos.depth; d > 0; d--) {
        if ($pos.node(d).type.name === 'listItem') {
            listItemDepth = d
            break
        }
    }

    if (listItemDepth <= 1) {
        return null
    }

    const listDepth = listItemDepth - 1
    const listNode = $pos.node(listDepth)

    if (!listNode || listNode.type.name !== 'orderedList') {
        return null
    }

    const parentDepth = listDepth - 1

    return {
        listIndex: $pos.index(parentDepth),
        listNode,
        listPos: $pos.before(listDepth),
        parentNode: $pos.node(parentDepth),
    }
}

function findPreviousOrderedList(parentNode: ProseMirrorNode, listIndex: number): ProseMirrorNode | null {
    for (let index = listIndex - 1; index >= 0; index--) {
        const sibling = parentNode.child(index)

        if (sibling.type.name === 'orderedList') {
            return sibling
        }

        if (isSkippableBetweenOrderedLists(sibling)) {
            continue
        }

        return null
    }

    return null
}

function updateOrderedListStart(editor: Editor, context: OrderedListContext, start: number) {
    const tr = editor.state.tr.setNodeMarkup(
        context.listPos,
        context.listNode.type,
        {
            ...context.listNode.attrs,
            start,
        },
        context.listNode.marks
    )

    editor.view.dispatch(tr)
    editor.commands.focus()
}

export function ListNumberMenu({ editor }: ListNumberMenuProps) {
    const [isOpen, setIsOpen] = useState(false)
    const [position, setPosition] = useState({ x: 0, y: 0 })
    const [targetPos, setTargetPos] = useState<number | null>(null)

    useEffect(() => {
        const unsubscribe = onOpenListMenu((event: OpenListMenuEvent) => {
            if (!editor) return

            // 确保位置有效
            if (event.pos === null || event.pos === undefined) return

            setTargetPos(event.pos)
            setPosition({ x: event.mouseX, y: event.mouseY })
            setIsOpen(true)
        })

        return unsubscribe
    }, [editor])

    const handleRestartNumbering = useCallback(() => {
        if (!editor || targetPos === null) return

        const context = getOrderedListContext(editor, targetPos)
        if (!context) return

        updateOrderedListStart(editor, context, 1)

        setIsOpen(false)
    }, [editor, targetPos])

    const handleContinueNumbering = useCallback(() => {
        if (!editor || targetPos === null) return

        const context = getOrderedListContext(editor, targetPos)
        if (!context) return

        const previousOrderedList = findPreviousOrderedList(context.parentNode, context.listIndex)
        if (!previousOrderedList) return

        updateOrderedListStart(editor, context, getNextOrderedListStart(previousOrderedList))

        setIsOpen(false)
    }, [editor, targetPos])

    return (
        <DropdownMenu open={isOpen} onOpenChange={setIsOpen} modal={false}>
            <DropdownMenuTrigger asChild>
                <div
                    style={{
                        position: 'fixed',
                        left: position.x,
                        top: position.y,
                        width: 1,
                        height: 1,
                        pointerEvents: 'none'
                    }}
                />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem onSelect={handleRestartNumbering}>
                    <ListRestart className="mr-2 h-4 w-4" />
                    重新开始编号
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleContinueNumbering}>
                    <ListTree className="mr-2 h-4 w-4" />
                    继续编号
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
