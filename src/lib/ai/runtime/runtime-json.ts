import { Prisma } from '@/lib/prisma'

export function normalizeJsonValue(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(item => item === undefined ? null : normalizeJsonValue(item))
    }

    if (value && typeof value === 'object') {
        return Object.keys(value as Record<string, unknown>)
            .sort()
            .reduce<Record<string, unknown>>((accumulator, key) => {
                const normalizedValue = normalizeJsonValue((value as Record<string, unknown>)[key])
                if (normalizedValue !== undefined) {
                    accumulator[key] = normalizedValue
                }
                return accumulator
            }, {})
    }

    return value
}

export function stableStringify(value: unknown): string {
    return JSON.stringify(normalizeJsonValue(value))
}

export function toPrismaJsonValue(value: unknown): Prisma.InputJsonValue {
    return normalizeJsonValue(value) as Prisma.InputJsonValue
}
