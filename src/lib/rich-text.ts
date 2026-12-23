const EMPTY_PARAGRAPH_PATTERN = /<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi

export function trimTrailingEmptyParagraphs(html: string): string {
    return html
        .trim()
        .replace(new RegExp(`(?:${EMPTY_PARAGRAPH_PATTERN.source}\\s*)+$`, 'i'), '')
}

export function normalizeRichTextDescription(content?: string | null): string | undefined {
    const trimmed = content?.trim() ?? ''
    if (!trimmed) {
        return undefined
    }

    const compacted = trimTrailingEmptyParagraphs(trimmed)
    const plainText = compacted
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    const hasStructuredContent = /<(img|table|ul|ol|blockquote|pre|hr)\b/i.test(compacted)

    return plainText || hasStructuredContent ? compacted : undefined
}
