const HEADING_TAGS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE'])
const BLOCK_CHILD_TAGS = new Set([
    'P',
    'DIV',
    'SECTION',
    'ARTICLE',
    'UL',
    'OL',
    'LI',
    'TABLE',
    'BLOCKQUOTE',
    'PRE',
    'HR',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
])

const STRONG_TEXT_CLASSES = ['font-semibold', 'font-bold', 'font-medium']
const DIVIDER_CLASSES = ['border-b', 'border-t', 'border-y', 'border-border', 'border-zinc-200', 'border-zinc-300']

function getStyleDeclarationValue(styleText: string, propertyName: string): string | null {
    const match = styleText.match(new RegExp(`${propertyName}\\s*:\\s*([^;]+)`, 'i'))
    return match?.[1]?.trim() || null
}

function parseFontSizeToPx(rawValue: string | null): number | null {
    if (!rawValue) {
        return null
    }

    const value = rawValue.trim().toLowerCase()

    if (value.endsWith('px')) {
        return Number.parseFloat(value)
    }

    if (value.endsWith('rem') || value.endsWith('em')) {
        return Number.parseFloat(value) * 16
    }

    if (value.endsWith('%')) {
        return (Number.parseFloat(value) / 100) * 16
    }

    const parsed = Number.parseFloat(value)
    return Number.isFinite(parsed) ? parsed : null
}

function parseFontWeight(rawValue: string | null): number | null {
    if (!rawValue) {
        return null
    }

    const value = rawValue.trim().toLowerCase()

    if (value === 'bold') {
        return 700
    }

    if (value === 'semibold') {
        return 600
    }

    if (value === 'medium') {
        return 500
    }

    const parsed = Number.parseInt(value, 10)
    return Number.isFinite(parsed) ? parsed : null
}

function hasBorderDividerStyle(styleText: string): boolean {
    const borderTop = getStyleDeclarationValue(styleText, 'border-top')
    const borderBottom = getStyleDeclarationValue(styleText, 'border-bottom')
    const height = getStyleDeclarationValue(styleText, 'height')

    const hasBorder = [borderTop, borderBottom].some(value => value && value !== 'none' && value !== '0' && value !== '0px')
    const numericHeight = parseFontSizeToPx(height)

    return Boolean(hasBorder && (numericHeight === null || numericHeight <= 2))
}

function hasStrongTextStyle(styleText: string): boolean {
    const fontWeight = parseFontWeight(getStyleDeclarationValue(styleText, 'font-weight'))
    return fontWeight !== null && fontWeight >= 500
}

export function hasStrongTextClass(classNames: string[]): boolean {
    return classNames.some(className => STRONG_TEXT_CLASSES.includes(className))
}

function inferHeadingLevelFromFontSize(fontSizePx: number | null): 1 | 2 | 3 | null {
    if (fontSizePx === null) {
        return null
    }

    if (fontSizePx >= 28) {
        return 1
    }

    if (fontSizePx >= 22) {
        return 2
    }

    if (fontSizePx >= 18) {
        return 3
    }

    return null
}

export function inferHeadingLevelFromClassNames(classNames: string[]): 1 | 2 | 3 | null {
    const hasHeadingWeight = hasStrongTextClass(classNames)

    if (!hasHeadingWeight) {
        return null
    }

    if (classNames.some(className => className.includes('text-4xl') || className.includes('text-3xl') || className.includes('text-2xl'))) {
        return 1
    }

    if (classNames.some(className => className.includes('text-xl'))) {
        return 2
    }

    if (classNames.some(className => className.includes('text-lg'))) {
        return 3
    }

    return null
}

export function inferHeadingLevelFromPresentation(classNames: string[], styleText: string): 1 | 2 | 3 | null {
    const classHeadingLevel = inferHeadingLevelFromClassNames(classNames)
    if (classHeadingLevel) {
        return classHeadingLevel
    }

    if (!hasStrongTextStyle(styleText)) {
        return null
    }

    return inferHeadingLevelFromFontSize(parseFontSizeToPx(getStyleDeclarationValue(styleText, 'font-size')))
}

export function shouldConvertToHorizontalRule(classNames: string[], textContent: string, styleText: string = ''): boolean {
    const trimmedText = textContent.trim()

    if (trimmedText.length > 0) {
        return false
    }

    return classNames.some(className => DIVIDER_CLASSES.includes(className)) || hasBorderDividerStyle(styleText)
}

function appendStyleDeclaration(styleText: string, declaration: string): string {
    const normalizedBase = styleText.trim().replace(/;+\s*$/, '')
    return normalizedBase ? `${normalizedBase}; ${declaration}` : declaration
}

function replaceTag(element: HTMLElement, nextTagName: string): HTMLElement {
    const replacement = element.ownerDocument.createElement(nextTagName)

    for (const attr of Array.from(element.attributes)) {
        if (attr.name === 'class') {
            continue
        }
        replacement.setAttribute(attr.name, attr.value)
    }

    while (element.firstChild) {
        replacement.appendChild(element.firstChild)
    }

    element.replaceWith(replacement)
    return replacement
}

function hasBlockChildren(element: HTMLElement): boolean {
    return Array.from(element.children).some(child => BLOCK_CHILD_TAGS.has(child.tagName))
}

export function normalizePastedHtml(html: string): string {
    if (!html.trim() || typeof DOMParser === 'undefined') {
        return html
    }

    const parser = new DOMParser()
    const doc = parser.parseFromString(html, 'text/html')
    const elements = Array.from(doc.body.querySelectorAll<HTMLElement>('*'))

    for (const originalElement of elements) {
        let element = originalElement
        const classNames = Array.from(element.classList)
        const existingStyle = element.getAttribute('style') || ''

        if (classNames.length === 0 && !existingStyle) {
            continue
        }

        if (shouldConvertToHorizontalRule(classNames, element.textContent || '', existingStyle)) {
            const hr = doc.createElement('hr')
            element.replaceWith(hr)
            continue
        }

        const headingLevel = inferHeadingLevelFromPresentation(classNames, existingStyle)
        if (
            headingLevel
            && HEADING_TAGS.has(element.tagName)
            && !hasBlockChildren(element)
            && (element.textContent || '').trim()
        ) {
            element = replaceTag(element, `h${headingLevel}`)
        }

        if ((hasStrongTextClass(classNames) || hasStrongTextStyle(existingStyle)) && element.tagName !== 'H1' && element.tagName !== 'H2' && element.tagName !== 'H3') {
            element.setAttribute('style', appendStyleDeclaration(existingStyle, 'font-weight: 600'))
        }

        if (classNames.length > 0) {
            element.removeAttribute('class')
        }
    }

    return doc.body.innerHTML
}
