import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { marked, Renderer, type Tokens } from 'marked'

const MARKDOWN_PARSE_OPTIONS = {
    async: false,
    gfm: true,
} as const

function normalizeClipboardText(text: string): string {
    return text.replace(/\r\n?/g, '\n')
}

function countBlankLines(raw: string): number {
    const newlineCount = (raw.match(/\n/g) ?? []).length

    // 两个换行表示一个空白段，额外换行继续累加。
    return Math.max(0, newlineCount - 1)
}

function renderBlankParagraphs(raw: string): string {
    const blankLineCount = countBlankLines(raw)

    return Array.from({ length: blankLineCount }, () => '<p></p>').join('')
}

function hasBlankLineParagraphs(text: string): boolean {
    return /\n[ \t]*\n/.test(normalizeClipboardText(text))
}

function lexMarkdown(text: string) {
    try {
        return marked.lexer(text, MARKDOWN_PARSE_OPTIONS)
    } catch {
        return []
    }
}

function isOrderedListToken(token: Tokens.Generic): token is Tokens.List {
    return token.type === 'list' && Boolean((token as Tokens.List).ordered)
}

function getOrderedListStart(token: Tokens.List): number {
    return typeof token.start === 'number' && token.start > 0 ? token.start : 1
}

function getNextOrderedListStart(token: Tokens.List): number {
    return getOrderedListStart(token) + token.items.length
}

function normalizeNestedTokenCollections(token: Tokens.Generic) {
    if ('tokens' in token && Array.isArray(token.tokens)) {
        normalizeOrderedListStarts(token.tokens as Tokens.Generic[])
    }

    if (!isOrderedListToken(token)) {
        return
    }

    token.items.forEach((item) => {
        if (Array.isArray(item.tokens)) {
            normalizeOrderedListStarts(item.tokens as Tokens.Generic[])
        }
    })
}

function normalizeOrderedListStarts(tokens: Tokens.Generic[]) {
    let previousOrderedList: Tokens.List | null = null
    let canContinueNumbering = false

    tokens.forEach((token) => {
        normalizeNestedTokenCollections(token)

        if (isOrderedListToken(token)) {
            if (previousOrderedList && canContinueNumbering && getOrderedListStart(token) === 1) {
                token.start = getNextOrderedListStart(previousOrderedList)
            }

            previousOrderedList = token
            canContinueNumbering = true
            return
        }

        if (token.type === 'space' || token.type === 'paragraph') {
            canContinueNumbering = previousOrderedList !== null
            return
        }

        previousOrderedList = null
        canContinueNumbering = false
    })
}

function hasInlineMarkdownTokens(tokens: Tokens.Generic[] | undefined): boolean {
    if (!tokens || tokens.length === 0) {
        return false
    }

    return tokens.some((token) => {
        if (
            token.type === 'strong'
            || token.type === 'em'
            || token.type === 'codespan'
            || token.type === 'del'
            || token.type === 'link'
            || token.type === 'image'
            || token.type === 'br'
        ) {
            return true
        }

        if ('tokens' in token && Array.isArray(token.tokens) && hasInlineMarkdownTokens(token.tokens as Tokens.Generic[])) {
            return true
        }

        return false
    })
}

export function isInlineMarkdownOnly(text: string): boolean {
    const normalized = normalizeClipboardText(text).trim()

    if (!normalized) {
        return false
    }

    const tokens = lexMarkdown(normalized)

    if (tokens.length !== 1 || tokens[0]?.type !== 'paragraph') {
        return false
    }

    const paragraph = tokens[0] as Tokens.Paragraph
    return hasInlineMarkdownTokens(paragraph.tokens as Tokens.Generic[] | undefined)
}

export function looksLikeMarkdown(text: string): boolean {
    const normalized = normalizeClipboardText(text)
    const trimmed = normalized.trim()

    if (!trimmed) {
        return false
    }

    const tokens = lexMarkdown(trimmed)

    if (tokens.length === 0) {
        return false
    }

    if (tokens.length > 1) {
        return true
    }

    const firstToken = tokens[0]

    if (firstToken.type !== 'paragraph') {
        return true
    }

    return hasInlineMarkdownTokens((firstToken as Tokens.Paragraph).tokens as Tokens.Generic[] | undefined)
}

export function hasExplicitMarkdownSyntax(text: string): boolean {
    const normalized = normalizeClipboardText(text)
    const trimmed = normalized.trim()

    if (!trimmed) {
        return false
    }

    const tokens = lexMarkdown(trimmed)

    if (tokens.length === 0) {
        return false
    }

    if (tokens.some(token => token.type !== 'paragraph' && token.type !== 'space')) {
        return true
    }

    return tokens.some((token) => (
        token.type === 'paragraph'
        && hasInlineMarkdownTokens((token as Tokens.Paragraph).tokens as Tokens.Generic[] | undefined)
    ))
}

export function renderMarkdownForPaste(text: string): string {
    const normalized = normalizeClipboardText(text)

    if (isInlineMarkdownOnly(normalized)) {
        return marked.parseInline(normalized, MARKDOWN_PARSE_OPTIONS) as string
    }

    const tokens = lexMarkdown(normalized)

    const renderer = new Renderer()

    renderer.space = ({ raw }: Tokens.Space) => renderBlankParagraphs(raw)

    normalizeOrderedListStarts(tokens as Tokens.Generic[])

    return marked.parser(tokens, {
        ...MARKDOWN_PARSE_OPTIONS,
        renderer,
    }) as string
}

type ClipboardPayload = {
    markdownText: string | null
    plainText: string | null
    htmlText: string | null
}

function getClipboardPayload(clipboardData: DataTransfer | null): ClipboardPayload {
    if (!clipboardData) {
        return {
            markdownText: null,
            plainText: null,
            htmlText: null,
        }
    }

    const markdownText = clipboardData.getData('text/markdown') || clipboardData.getData('text/x-markdown')
    const htmlText = clipboardData.getData('text/html')
    const plainText = clipboardData.getData('text/plain')

    return {
        markdownText: markdownText.trim() ? markdownText : null,
        plainText: plainText.trim() ? plainText : null,
        htmlText: htmlText.trim() ? htmlText : null,
    }
}

export function shouldHandleMarkdownPaste({ markdownText, plainText, htmlText }: ClipboardPayload): boolean {
    if (markdownText && looksLikeMarkdown(markdownText)) {
        return true
    }

    if (!plainText || !looksLikeMarkdown(plainText)) {
        return false
    }

    if (htmlText) {
        return hasExplicitMarkdownSyntax(plainText)
    }

    return hasExplicitMarkdownSyntax(plainText) || hasBlankLineParagraphs(plainText)
}

export const MarkdownPaste = Extension.create({
    name: 'markdownPaste',

    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: new PluginKey('markdownPaste'),
                props: {
                    handlePaste: (_view, event) => {
                        const payload = getClipboardPayload(event.clipboardData ?? null)
                        const text = payload.markdownText ?? payload.plainText

                        if (!text || !shouldHandleMarkdownPaste(payload)) {
                            return false
                        }

                        const html = renderMarkdownForPaste(text)

                        if (!html.trim()) {
                            return false
                        }

                        event.preventDefault()
                        this.editor.commands.insertContent(html, {
                            parseOptions: {
                                preserveWhitespace: 'full',
                            },
                        })

                        return true
                    },
                },
            }),
        ]
    },
})
