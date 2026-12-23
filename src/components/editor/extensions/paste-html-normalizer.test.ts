import { describe, expect, it } from 'vitest'

import {
    hasStrongTextClass,
    inferHeadingLevelFromClassNames,
    inferHeadingLevelFromPresentation,
    shouldConvertToHorizontalRule,
} from './paste-html-normalizer'

describe('hasStrongTextClass', () => {
    it('detects tailwind font weight classes', () => {
        expect(hasStrongTextClass(['font-semibold'])).toBe(true)
        expect(hasStrongTextClass(['font-bold', 'text-2xl'])).toBe(true)
        expect(hasStrongTextClass(['font-normal'])).toBe(false)
    })
})

describe('inferHeadingLevelFromClassNames', () => {
    it('maps common heading class combinations to heading levels', () => {
        expect(inferHeadingLevelFromClassNames(['text-2xl', 'font-semibold'])).toBe(1)
        expect(inferHeadingLevelFromClassNames(['text-xl', 'font-bold'])).toBe(2)
        expect(inferHeadingLevelFromClassNames(['text-lg', 'font-semibold'])).toBe(3)
    })

    it('ignores plain bold text without heading sizing', () => {
        expect(inferHeadingLevelFromClassNames(['font-semibold'])).toBe(null)
    })
})

describe('inferHeadingLevelFromPresentation', () => {
    it('supports inline style based heading inference', () => {
        expect(inferHeadingLevelFromPresentation([], 'font-size: 32px; font-weight: 700;')).toBe(1)
        expect(inferHeadingLevelFromPresentation([], 'font-size: 24px; font-weight: 600;')).toBe(2)
        expect(inferHeadingLevelFromPresentation([], 'font-size: 18px; font-weight: 600;')).toBe(3)
    })

    it('does not convert plain bold inline text into headings', () => {
        expect(inferHeadingLevelFromPresentation([], 'font-weight: 600;')).toBe(null)
    })
})

describe('shouldConvertToHorizontalRule', () => {
    it('detects empty divider blocks', () => {
        expect(shouldConvertToHorizontalRule(['border-b', 'border-border'], '')).toBe(true)
        expect(shouldConvertToHorizontalRule(['border-t'], '   ')).toBe(true)
        expect(shouldConvertToHorizontalRule([], '', 'border-top: 1px solid rgb(229, 231, 235); height: 1px;')).toBe(true)
    })

    it('does not convert non-empty blocks to horizontal rules', () => {
        expect(shouldConvertToHorizontalRule(['border-b', 'border-border'], '分隔内容')).toBe(false)
    })
})
