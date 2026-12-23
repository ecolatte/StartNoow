import type { CSSProperties } from 'react'

export type EditorVariant = 'full' | 'compact' | 'minimal'

type EditorGutterMode = 'external' | 'inline'

const EDITOR_LAYOUT_TOKENS = {
    full: {
        paddingX: {
            spacious: 16,
            compact: 12,
        },
        paddingTop: {
            spacious: 0,
            compact: 0,
        },
        paddingBottom: {
            spacious: 0,
            compact: 0,
        },
        gutter: 56,
        mode: {
            spacious: 'external',
            compact: 'inline',
        },
    },
    compact: {
        paddingX: {
            spacious: 12,
            compact: 8,
        },
        paddingTop: {
            spacious: 0,
            compact: 0,
        },
        paddingBottom: {
            spacious: 0,
            compact: 0,
        },
        gutter: 56,
        mode: {
            spacious: 'external',
            compact: 'inline',
        },
    },
    minimal: {
        paddingX: {
            spacious: 8,
            compact: 6,
        },
        paddingTop: {
            spacious: 4,
            compact: 4,
        },
        paddingBottom: {
            spacious: 8,
            compact: 8,
        },
        gutter: 56,
        mode: {
            spacious: 'inline',
            compact: 'inline',
        },
    },
} as const satisfies Record<EditorVariant, {
    paddingX: Record<'spacious' | 'compact', number>
    paddingTop: Record<'spacious' | 'compact', number>
    paddingBottom: Record<'spacious' | 'compact', number>
    gutter: number
    mode: Record<'spacious' | 'compact', EditorGutterMode>
}>

function resolveShellLayout(mode: EditorGutterMode, gutter: number) {
    if (mode === 'external' && gutter > 0) {
        return {
            width: `calc(100% + ${gutter * 2}px)`,
            offset: `${-gutter}px`,
        }
    }

    return {
        width: '100%',
        offset: '0px',
    }
}

export function getEditorLayoutCssVars(
    variant: EditorVariant,
    showBlockHandles: boolean
): CSSProperties {
    const tokens = EDITOR_LAYOUT_TOKENS[variant]
    const gutter = showBlockHandles ? tokens.gutter : 0
    const spaciousShell = resolveShellLayout(tokens.mode.spacious, gutter)
    const compactShell = resolveShellLayout(tokens.mode.compact, gutter)

    return {
        ['--editor-spacious-padding-x' as string]: `${tokens.paddingX.spacious}px`,
        ['--editor-compact-padding-x' as string]: `${tokens.paddingX.compact}px`,
        ['--editor-spacious-padding-top' as string]: `${tokens.paddingTop.spacious}px`,
        ['--editor-compact-padding-top' as string]: `${tokens.paddingTop.compact}px`,
        ['--editor-spacious-padding-bottom' as string]: `${tokens.paddingBottom.spacious}px`,
        ['--editor-compact-padding-bottom' as string]: `${tokens.paddingBottom.compact}px`,
        ['--editor-spacious-gutter-width' as string]: `${gutter}px`,
        ['--editor-compact-gutter-width' as string]: `${gutter}px`,
        ['--editor-spacious-shell-width' as string]: spaciousShell.width,
        ['--editor-compact-shell-width' as string]: compactShell.width,
        ['--editor-spacious-shell-offset' as string]: spaciousShell.offset,
        ['--editor-compact-shell-offset' as string]: compactShell.offset,
    }
}
