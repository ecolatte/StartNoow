export interface ExtractedMention {
    id: string
    type: string
    label?: string | null
}

function normalizeMentionType(type: string | null | undefined): string | null {
    if (!type) return null

    const normalized = type.toLowerCase()
    if (normalized === 'user') return 'member'
    if (normalized === 'doc') return 'document'
    return normalized
}

function dedupeMentions(mentions: ExtractedMention[]): ExtractedMention[] {
    const seen = new Set<string>()

    return mentions.filter((mention) => {
        const normalizedType = normalizeMentionType(mention.type)
        if (!mention.id || !normalizedType) {
            return false
        }

        const key = `${normalizedType}:${mention.id}`
        if (seen.has(key)) {
            return false
        }

        seen.add(key)
        mention.type = normalizedType
        return true
    })
}

function traverseJsonMentions(node: unknown, mentions: ExtractedMention[]) {
    if (!node || typeof node !== 'object') {
        return
    }

    const candidate = node as {
        type?: string
        attrs?: {
            id?: string
            type?: string
            label?: string
        }
        content?: unknown[]
    }

    if (candidate.type === 'mention' && candidate.attrs?.id) {
        mentions.push({
            id: candidate.attrs.id,
            type: candidate.attrs.type || '',
            label: candidate.attrs.label,
        })
    }

    if (Array.isArray(candidate.content)) {
        candidate.content.forEach((child) => traverseJsonMentions(child, mentions))
    }
}

function tryExtractJsonMentions(content: string): ExtractedMention[] {
    const trimmed = content.trim()
    if (!trimmed || !['{', '['].includes(trimmed[0] || '')) {
        return []
    }

    try {
        const parsed = JSON.parse(trimmed)
        const mentions: ExtractedMention[] = []
        traverseJsonMentions(parsed, mentions)
        return mentions
    } catch {
        return []
    }
}

function parseHtmlAttributes(tag: string): Record<string, string> {
    const attributes: Record<string, string> = {}
    const attributePattern = /([^\s=/>]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
    let match: RegExpExecArray | null = null

    while ((match = attributePattern.exec(tag)) !== null) {
        const [, rawName, doubleQuoted, singleQuoted, unquoted] = match
        if (!rawName || rawName === 'span') {
            continue
        }

        attributes[rawName] = doubleQuoted ?? singleQuoted ?? unquoted ?? ''
    }

    return attributes
}

function tryExtractHtmlMentions(content: string): ExtractedMention[] {
    const mentions: ExtractedMention[] = []
    const tagPattern = /<span\b[^>]*>/gi
    let match: RegExpExecArray | null = null

    while ((match = tagPattern.exec(content)) !== null) {
        const tag = match[0]
        const attrs = parseHtmlAttributes(tag)
        const className = attrs.class || ''
        const type = attrs['data-type']
        const id = attrs['data-id']
        const isMention =
            'data-mention' in attrs ||
            className.split(/\s+/).includes('mention')

        if (!isMention || !id || !type) {
            continue
        }

        mentions.push({
            id,
            type,
            label: attrs['data-label'] || null,
        })
    }

    return mentions
}

function tryExtractMentionUrlMentions(content: string): ExtractedMention[] {
    const mentions: ExtractedMention[] = []
    const urlPattern = /mention:\/\/([^/\s)]+)\/([^/\s)]+)\/([^\s)]+)/gi
    let match: RegExpExecArray | null = null

    while ((match = urlPattern.exec(content)) !== null) {
        const [, type, id, encodedLabel] = match
        mentions.push({
            id: decodeURIComponent(id),
            type: decodeURIComponent(type),
            label: decodeURIComponent(encodedLabel),
        })
    }

    return mentions
}

export function extractMentionsFromContent(content: unknown): ExtractedMention[] {
    if (!content) {
        return []
    }

    const mentions: ExtractedMention[] = []

    if (typeof content === 'string') {
        mentions.push(...tryExtractJsonMentions(content))
        mentions.push(...tryExtractHtmlMentions(content))
        mentions.push(...tryExtractMentionUrlMentions(content))
        return dedupeMentions(mentions)
    }

    if (typeof content === 'object') {
        traverseJsonMentions(content, mentions)
    }

    return dedupeMentions(mentions)
}

export function extractMemberMentionIds(content: unknown): string[] {
    return extractMentionIdsByType(content, 'member')
        .filter((id) => id !== 'all')
}

export function diffAddedMemberMentionIds(previousContent: unknown, nextContent: unknown): string[] {
    const previous = new Set(extractMemberMentionIds(previousContent))
    const current = extractMemberMentionIds(nextContent)

    return current.filter((id) => !previous.has(id))
}

export function extractAgentMentionIds(content: unknown): string[] {
    return extractMentionIdsByType(content, 'agent')
}

export function diffAddedAgentMentionIds(previousContent: unknown, nextContent: unknown): string[] {
    const previous = new Set(extractAgentMentionIds(previousContent))
    const current = extractAgentMentionIds(nextContent)

    return current.filter((id) => !previous.has(id))
}

function extractMentionIdsByType(content: unknown, type: string): string[] {
    return extractMentionsFromContent(content)
        .filter((mention) => mention.type === type)
        .map((mention) => mention.id)
}
