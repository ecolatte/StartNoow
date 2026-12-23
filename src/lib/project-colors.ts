const GENERATED_COLOR_ATTEMPTS = 720

export const PROJECT_COLOR_PALETTE = [
    '#EF4444',
    '#F97316',
    '#F59E0B',
    '#84CC16',
    '#10B981',
    '#06B6D4',
    '#3B82F6',
    '#8B5CF6',
    '#D946EF',
    '#F43F5E',
] as const

export function normalizeProjectColor(color?: string | null) {
    if (!color) {
        return null
    }

    const normalized = color.trim().toUpperCase()
    return /^#[0-9A-F]{6}$/.test(normalized) ? normalized : null
}

function hslToHex(hue: number, saturation: number, lightness: number) {
    const s = saturation / 100
    const l = lightness / 100

    const chroma = (1 - Math.abs(2 * l - 1)) * s
    const segment = hue / 60
    const x = chroma * (1 - Math.abs((segment % 2) - 1))

    let red = 0
    let green = 0
    let blue = 0

    if (segment >= 0 && segment < 1) {
        red = chroma
        green = x
    } else if (segment >= 1 && segment < 2) {
        red = x
        green = chroma
    } else if (segment >= 2 && segment < 3) {
        green = chroma
        blue = x
    } else if (segment >= 3 && segment < 4) {
        green = x
        blue = chroma
    } else if (segment >= 4 && segment < 5) {
        red = x
        blue = chroma
    } else {
        red = chroma
        blue = x
    }

    const match = l - chroma / 2
    const toHex = (value: number) =>
        Math.round((value + match) * 255)
            .toString(16)
            .padStart(2, '0')
            .toUpperCase()

    return `#${toHex(red)}${toHex(green)}${toHex(blue)}`
}

function buildGeneratedProjectColor(seed: number) {
    const hue = (seed * 137.508) % 360
    const saturation = 64 + (seed % 3) * 6
    const lightness = 52 + (seed % 2) * 6

    return hslToHex(hue, saturation, lightness)
}

export function pickAvailableProjectColor(
    usedColors: Iterable<string | null | undefined>,
    preferredColor?: string | null
) {
    const normalizedUsedColors = new Set(
        Array.from(usedColors)
            .map(color => normalizeProjectColor(color))
            .filter((color): color is string => color !== null)
    )

    const normalizedPreferredColor = normalizeProjectColor(preferredColor)
    if (normalizedPreferredColor && !normalizedUsedColors.has(normalizedPreferredColor)) {
        return normalizedPreferredColor
    }

    for (const color of PROJECT_COLOR_PALETTE) {
        if (!normalizedUsedColors.has(color)) {
            return color
        }
    }

    for (let attempt = 0; attempt < GENERATED_COLOR_ATTEMPTS; attempt++) {
        const candidate = buildGeneratedProjectColor(normalizedUsedColors.size + attempt)
        if (!normalizedUsedColors.has(candidate)) {
            return candidate
        }
    }

    return buildGeneratedProjectColor(normalizedUsedColors.size + GENERATED_COLOR_ATTEMPTS)
}

export function planProjectColorRepairs<T extends { id: string; color?: string | null }>(projects: T[]) {
    const usedColors = new Set<string>()
    const updates: Array<{ id: string; color: string }> = []

    for (const project of projects) {
        const normalizedColor = normalizeProjectColor(project.color)

        if (normalizedColor && !usedColors.has(normalizedColor)) {
            usedColors.add(normalizedColor)

            if (project.color?.trim() !== normalizedColor) {
                updates.push({
                    id: project.id,
                    color: normalizedColor,
                })
            }

            continue
        }

        const replacementColor = pickAvailableProjectColor(usedColors)
        usedColors.add(replacementColor)
        updates.push({
            id: project.id,
            color: replacementColor,
        })
    }

    return updates
}
