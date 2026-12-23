import { createMentionMarkdown, type MentionEntity, type MentionType } from '@/lib/ai/mentions'

const MARKDOWN_MENTION_PATTERN = /\[([^\]]+)\]\((mention:\/\/[^)]+)\)/g

type ParsedMentionUrl = {
    type: MentionType
    id: string
    label: string
}

function normalizeMentionType(type: string): MentionType {
    if (type === 'doc') return 'document'
    if (type === 'member') return 'member'
    return type as MentionType
}

function parseMentionUrl(url: string): ParsedMentionUrl | null {
    if (!url.startsWith('mention://')) {
        return null
    }

    const path = url.replace('mention://', '')
    const parts = path.split('/')
    if (parts.length < 3) {
        return null
    }

    const [rawType, id, ...labelParts] = parts
    const label = decodeURIComponent(labelParts.join('/'))

    return {
        type: normalizeMentionType(decodeURIComponent(rawType)),
        id: decodeURIComponent(id),
        label,
    }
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

export function decodeMentionMarkdown(content: string): {
    text: string
    mentionedEntities: MentionEntity[]
} {
    const mentionedEntities: MentionEntity[] = []

    const text = content.replace(MARKDOWN_MENTION_PATTERN, (_, label: string, url: string) => {
        const parsed = parseMentionUrl(url)
        if (!parsed) {
            return label
        }

        mentionedEntities.push({
            id: parsed.id,
            type: parsed.type,
            name: parsed.label,
        })

        return `@${parsed.label}`
    })

    return {
        text,
        mentionedEntities: dedupeMentionEntities(mentionedEntities),
    }
}

export function encodeMentionMarkdown(content: string, mentionedEntities: MentionEntity[]): string {
    let result = content

    for (const entity of dedupeMentionEntities(mentionedEntities)) {
        const escapedName = entity.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const regex = new RegExp(`@${escapedName}(?=\\s|$|[，。！？、：；,.!?;:()（）\\[\\]{}])`, 'g')
        result = result.replace(regex, createMentionMarkdown(entity.type, entity.id, entity.name))
    }

    return result
}

export function renderMentionMarkdownToSegments(content: string): Array<
    | { type: 'text'; value: string }
    | { type: 'mention'; value: string; mentionType: MentionType; mentionId: string }
> {
    const segments: Array<
        | { type: 'text'; value: string }
        | { type: 'mention'; value: string; mentionType: MentionType; mentionId: string }
    > = []

    let lastIndex = 0
    let match: RegExpExecArray | null = null
    MARKDOWN_MENTION_PATTERN.lastIndex = 0

    while ((match = MARKDOWN_MENTION_PATTERN.exec(content)) !== null) {
        const [fullMatch, label, url] = match

        if (match.index > lastIndex) {
            segments.push({
                type: 'text',
                value: content.slice(lastIndex, match.index),
            })
        }

        const parsed = parseMentionUrl(url)
        if (parsed) {
            segments.push({
                type: 'mention',
                value: parsed.label,
                mentionType: parsed.type,
                mentionId: parsed.id,
            })
        } else {
            segments.push({
                type: 'text',
                value: fullMatch,
            })
        }

        lastIndex = match.index + fullMatch.length
        if (label && lastIndex < match.index + fullMatch.length) {
            lastIndex = match.index + fullMatch.length
        }
    }

    if (lastIndex < content.length) {
        segments.push({
            type: 'text',
            value: content.slice(lastIndex),
        })
    }

    return segments.length > 0 ? segments : [{ type: 'text', value: content }]
}
