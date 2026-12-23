'use client'

import * as React from 'react'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { CategorizedMentionMenu, type CategorizedMentionMenuRef } from '@/components/layout/categorized-mention-menu'
import { detectMentionTrigger, insertMention } from '@/components/layout/mention-menu'
import type { MentionItem } from '@/app/actions/mentions'
import type { MentionEntity } from '@/lib/ai/mentions'

interface TaskCommentInputProps {
    value: string
    onChange: (value: string) => void
    mentionedEntities: MentionEntity[]
    onMentionedEntitiesChange: (entities: MentionEntity[]) => void
    onSubmit: () => void
    placeholder?: string
    disabled?: boolean
    submitDisabled?: boolean
    submitLabel?: string
    minHeightClassName?: string
    className?: string
    compact?: boolean
}

function dedupeMentionEntities(entities: MentionEntity[]): MentionEntity[] {
    const seen = new Set<string>()

    return entities.filter((entity) => {
        const key = `${entity.type}:${entity.id}`
        if (seen.has(key)) {
            return false
        }

        seen.add(key)
        return true
    })
}

export function TaskCommentInput({
    value,
    onChange,
    mentionedEntities,
    onMentionedEntitiesChange,
    onSubmit,
    placeholder = '添加评论...',
    disabled = false,
    submitDisabled = false,
    submitLabel = '发送评论',
    minHeightClassName = 'min-h-[56px]',
    className,
    compact = false,
}: TaskCommentInputProps) {
    const inputRef = React.useRef<HTMLTextAreaElement>(null)
    const mentionMenuRef = React.useRef<CategorizedMentionMenuRef>(null)
    const [mentionMenuState, setMentionMenuState] = React.useState<{
        isOpen: boolean
        query: string
        startIndex: number
    }>({ isOpen: false, query: '', startIndex: -1 })
    const [mentionSelectedIndex, setMentionSelectedIndex] = React.useState(0)

    const handleValueChange = (nextValue: string, cursorPosition: number) => {
        onChange(nextValue)

        const mentionTrigger = detectMentionTrigger(nextValue, cursorPosition)
        if (mentionTrigger.isTriggered) {
            setMentionMenuState({
                isOpen: true,
                query: mentionTrigger.query,
                startIndex: mentionTrigger.startIndex,
            })
            setMentionSelectedIndex(0)
            return
        }

        setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })
    }

    const handleMentionSelect = (item: MentionItem) => {
        if (!inputRef.current) {
            return
        }

        const entity: MentionEntity = {
            id: item.id,
            type: item.type as MentionEntity['type'],
            name: item.name,
            description: item.meta,
            metadata: item.metadata,
        }

        const cursorPosition = inputRef.current.selectionStart || value.length
        const { newText, newCursorPosition } = insertMention(
            value,
            cursorPosition,
            entity,
            mentionMenuState.startIndex
        )

        onChange(newText)
        onMentionedEntitiesChange(dedupeMentionEntities([...mentionedEntities, entity]))
        setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })

        window.setTimeout(() => {
            if (!inputRef.current) {
                return
            }

            inputRef.current.focus()
            inputRef.current.setSelectionRange(newCursorPosition, newCursorPosition)
        }, 0)
    }

    const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (mentionMenuState.isOpen && mentionMenuRef.current) {
            const handled = mentionMenuRef.current.onKeyDown({ event: event.nativeEvent as KeyboardEvent })
            if (handled) {
                event.preventDefault()
                return
            }
        }

        if (event.key === 'Escape' && mentionMenuState.isOpen) {
            setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })
            event.preventDefault()
            return
        }

        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault()
            onSubmit()
        }
    }

    return (
        <div className={className}>
            <div className="relative rounded-xl bg-muted/30 p-3 transition-colors">
                {mentionMenuState.isOpen && (
                    <CategorizedMentionMenu
                        ref={mentionMenuRef}
                        query={mentionMenuState.query}
                        onSelect={handleMentionSelect}
                        onClose={() => setMentionMenuState({ isOpen: false, query: '', startIndex: -1 })}
                        selectedIndex={mentionSelectedIndex}
                        onSelectedIndexChange={setMentionSelectedIndex}
                        excludedCategories={['agents']}
                        className="absolute bottom-full left-0 right-0 mb-2 z-50"
                    />
                )}

                <Textarea
                    ref={inputRef}
                    placeholder={placeholder}
                    value={value}
                    disabled={disabled}
                    onChange={(event) => handleValueChange(event.target.value, event.target.selectionStart || 0)}
                    onKeyDown={handleKeyDown}
                    className={`${minHeightClassName} w-full resize-none border-0 shadow-none !bg-transparent focus-visible:ring-0 placeholder:text-muted-foreground/60 ${compact ? '' : 'pb-9'}`}
                />

                <div className="absolute right-3 bottom-4 flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">⌘/Ctrl+Enter</span>
                    <Button
                        size="icon"
                        onClick={onSubmit}
                        disabled={submitDisabled || disabled}
                        className="h-7 w-7 rounded-full"
                        title={submitLabel}
                    >
                        <ArrowUp className="h-4 w-4" />
                    </Button>
                </div>
            </div>
        </div>
    )
}
