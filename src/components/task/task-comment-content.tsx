'use client'

import * as React from 'react'
import { MentionChip } from '@/components/chat/mention-chip'
import { renderMentionMarkdownToSegments } from '@/lib/mention-markdown'
import type { MentionType } from '@/lib/ai/mentions'

interface TaskCommentContentProps {
    content: string
    className?: string
}

function renderTextWithLineBreaks(value: string) {
    const lines = value.split('\n')

    return lines.map((line, index) => (
        <React.Fragment key={`line-${index}`}>
            {line}
            {index < lines.length - 1 ? <br /> : null}
        </React.Fragment>
    ))
}

export function TaskCommentContent({ content, className }: TaskCommentContentProps) {
    const segments = React.useMemo(() => renderMentionMarkdownToSegments(content), [content])
    const getChipType = (type: MentionType): 'project' | 'doc' | 'client' | 'member' | 'task' | 'agent' | undefined => {
        if (type === 'document') return 'doc'
        if (type === 'project' || type === 'client' || type === 'member' || type === 'task' || type === 'agent') {
            return type
        }
        return undefined
    }

    return (
        <div className={className}>
            {segments.map((segment, index) => {
                if (segment.type === 'mention') {
                    const chipType = getChipType(segment.mentionType)

                    if (!chipType) {
                        return (
                            <React.Fragment key={`text-fallback-${index}`}>
                                @{segment.value}
                            </React.Fragment>
                        )
                    }

                    return (
                        <MentionChip
                            key={`mention-${segment.mentionType}-${segment.mentionId}-${index}`}
                            type={chipType}
                            id={segment.mentionId}
                            label={segment.value}
                            className="mx-0.5"
                        />
                    )
                }

                return (
                    <React.Fragment key={`text-${index}`}>
                        {renderTextWithLineBreaks(segment.value)}
                    </React.Fragment>
                )
            })}
        </div>
    )
}
