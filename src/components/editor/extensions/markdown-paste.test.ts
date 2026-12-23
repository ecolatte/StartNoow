import { describe, expect, it } from 'vitest'

import {
    hasExplicitMarkdownSyntax,
    isInlineMarkdownOnly,
    looksLikeMarkdown,
    renderMarkdownForPaste,
    shouldHandleMarkdownPaste,
} from './markdown-paste'

describe('looksLikeMarkdown', () => {
    it('treats blank-line separated text as markdown-like paste content', () => {
        expect(looksLikeMarkdown('第一段\n\n第二段')).toBe(true)
    })

    it('detects explicit markdown syntax', () => {
        expect(looksLikeMarkdown('# 标题\n\n正文')).toBe(true)
        expect(looksLikeMarkdown('- 列表项')).toBe(true)
        expect(looksLikeMarkdown('---')).toBe(true)
        expect(looksLikeMarkdown('标题\n===')).toBe(true)
    })

    it('ignores plain single-line text', () => {
        expect(looksLikeMarkdown('普通单行文本')).toBe(false)
    })
})

describe('isInlineMarkdownOnly', () => {
    it('detects inline bold markdown without treating it as a block', () => {
        expect(isInlineMarkdownOnly('这是 **加粗** 文本')).toBe(true)
        expect(isInlineMarkdownOnly('**加粗**')).toBe(true)
    })
})

describe('hasExplicitMarkdownSyntax', () => {
    it('returns false for plain paragraph text separated by blank lines', () => {
        expect(hasExplicitMarkdownSyntax('标题\n\n正文')).toBe(false)
    })

    it('returns true for actual markdown constructs', () => {
        expect(hasExplicitMarkdownSyntax('# 标题')).toBe(true)
        expect(hasExplicitMarkdownSyntax('这是 **加粗** 文本')).toBe(true)
        expect(hasExplicitMarkdownSyntax('---')).toBe(true)
    })
})

describe('shouldHandleMarkdownPaste', () => {
    it('keeps html paste on the default rich-text path when plain text only has blank paragraphs', () => {
        expect(shouldHandleMarkdownPaste({
            markdownText: null,
            plainText: '标题\n\n正文',
            htmlText: '<h1>标题</h1><p>正文</p>',
        })).toBe(false)
    })

    it('still handles plain-text paragraph paste without html', () => {
        expect(shouldHandleMarkdownPaste({
            markdownText: null,
            plainText: '第一段\n\n第二段',
            htmlText: null,
        })).toBe(true)
    })

    it('prefers explicit markdown even when html is present', () => {
        expect(shouldHandleMarkdownPaste({
            markdownText: null,
            plainText: '# 标题\n\n这是 **加粗** 文本',
            htmlText: '<p># 标题</p>',
        })).toBe(true)
    })
})

describe('renderMarkdownForPaste', () => {
    it('preserves a single blank line as an empty paragraph', () => {
        expect(renderMarkdownForPaste('第一段\n\n第二段')).toBe('<p>第一段</p>\n<p></p><p>第二段</p>\n')
    })

    it('preserves multiple consecutive blank lines', () => {
        expect(renderMarkdownForPaste('第一段\n\n\n第二段')).toBe('<p>第一段</p>\n<p></p><p></p><p>第二段</p>\n')
    })

    it('keeps loose lists valid without adding extra top-level empty paragraphs', () => {
        expect(renderMarkdownForPaste('- A\n\n- B')).toBe('<ul>\n<li><p>A</p>\n</li>\n<li><p>B</p>\n</li>\n</ul>\n')
    })

    it('continues ordered-list numbering across paragraphs when paste splits lists', () => {
        expect(renderMarkdownForPaste('1. 第一项\n\n正文一\n\n1. 第二项\n\n正文二')).toBe(
            '<ol>\n<li>第一项</li>\n</ol>\n<p></p><p>正文一</p>\n<p></p><ol start="2">\n<li>第二项</li>\n</ol>\n<p></p><p>正文二</p>\n'
        )
    })

    it('renders inline bold markdown without wrapping it in a paragraph', () => {
        expect(renderMarkdownForPaste('这是 **加粗** 文本')).toBe('这是 <strong>加粗</strong> 文本')
    })

    it('renders horizontal rules and setext headings', () => {
        expect(renderMarkdownForPaste('---')).toBe('<hr>\n')
        expect(renderMarkdownForPaste('标题\n===')).toBe('<h1>标题</h1>\n')
    })
})
