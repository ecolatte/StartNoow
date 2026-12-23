import React, { useState, forwardRef, useImperativeHandle, useRef } from 'react'
import { CategorizedMentionMenu, type CategorizedMentionMenuRef } from '@/components/layout/categorized-mention-menu'
import { MentionItem } from '@/app/actions/mentions'

import { Editor, Range } from '@tiptap/core'

export interface MentionMenuAdapterRef {
    onKeyDown: (props: { event: KeyboardEvent }) => boolean
}

interface MentionMenuAdapterProps {
    query: string
    command: (props: { id: string; label: string; type: MentionItem['type'] }) => void
    onExit?: () => void
    editor?: Editor | null
    range?: Range
    // Tiptap passes other props like decorationNode, text, range, etc.
}

import { emitTriggerTaskCreator } from '@/lib/events'

export const MentionMenuAdapter = forwardRef<MentionMenuAdapterRef, MentionMenuAdapterProps>(
    ({ query, command, onExit, editor, range }, ref) => {
        const [selectedIndex, setSelectedIndex] = useState(0)
        const menuRef = useRef<CategorizedMentionMenuRef>(null)

        useImperativeHandle(ref, () => ({
            onKeyDown: (props) => {
                return menuRef.current?.onKeyDown(props) ?? false
            }
        }))

        const handleSelect = (item: MentionItem) => {
            if (item.id === 'create-task') {
                if (editor) {
                    // 删除触发的文本 (@)
                    if (range) {
                        editor.chain().focus().deleteRange(range).run()
                    }

                    const { from } = editor.state.selection
                    const coords = editor.view.coordsAtPos(from)
                    emitTriggerTaskCreator({
                        x: coords.left,
                        y: coords.bottom + 5
                    })
                }
                onExit?.()
                return
            }

            // Map MentionItem to Tiptap mention attributes
            // Tiptap mention expects: id, label (or custom mapping)
            command({
                id: item.id,
                label: item.name,
                type: item.type
            })
        }

        return (
            <CategorizedMentionMenu
                ref={menuRef}
                query={query}
                onSelect={handleSelect}
                onClose={() => { }} // Suggestion plugin handles closing via items update usually, but we might rely on command executing
                selectedIndex={selectedIndex}
                onSelectedIndexChange={setSelectedIndex}
                className="relative min-w-[240px]" // Use relative positioning for Tiptap popup
            />
        )
    }
)

MentionMenuAdapter.displayName = 'MentionMenuAdapter'
