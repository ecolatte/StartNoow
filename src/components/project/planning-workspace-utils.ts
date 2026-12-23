import { format, isValid } from 'date-fns'

function toValidDate(value?: string | Date | null): Date | null {
    if (!value) {
        return null
    }

    const date = value instanceof Date ? value : new Date(value)
    return isValid(date) ? date : null
}

export function formatBlueprintDateTime(value?: string | Date | null): string | null {
    if (typeof value === 'string') {
        const matchedDateTime = value.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/)
        if (matchedDateTime) {
            return `${matchedDateTime[1]} ${matchedDateTime[2]}`
        }

        const matchedDateOnly = value.match(/^(\d{4}-\d{2}-\d{2})/)
        if (matchedDateOnly) {
            return matchedDateOnly[1]
        }
    }

    const date = toValidDate(value)
    if (!date) {
        return null
    }

    return format(date, 'yyyy-MM-dd HH:mm')
}

export function formatBlueprintDateRange(start?: string | Date | null, end?: string | Date | null): string {
    const startText = formatBlueprintDateTime(start)
    const endText = formatBlueprintDateTime(end)

    if (!startText && !endText) {
        return '未设置时间范围'
    }

    return `${startText || '未定'} - ${endText || '未定'}`
}

export function formatBlueprintTaskSchedule(
    start?: string | Date | null,
    end?: string | Date | null,
    dueDate?: string | Date | null
): string | null {
    const parts: string[] = []
    const startText = formatBlueprintDateTime(start)
    const endText = formatBlueprintDateTime(end)
    const dueDateText = formatBlueprintDateTime(dueDate)

    if (startText || endText) {
        parts.push(`${startText || '未定'} - ${endText || '未定'}`)
    }

    if (dueDateText) {
        parts.push(`截止 ${dueDateText}`)
    }

    return parts.length > 0 ? parts.join(' · ') : null
}
