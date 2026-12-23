import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'

const CHINESE_WEEKDAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

function toDate(date: Date | string | number) {
    return date instanceof Date ? date : new Date(date)
}

export function formatChineseWeekday(date: Date | string | number) {
    return CHINESE_WEEKDAY_SHORT[toDate(date).getDay()]
}

export function formatMonthDayWithChineseWeekday(date: Date | string | number) {
    const resolvedDate = toDate(date)
    return `${format(resolvedDate, 'M月d日', { locale: zhCN })} ${formatChineseWeekday(resolvedDate)}`
}

export function formatDateTimeWithChineseWeekday(date: Date | string | number) {
    const resolvedDate = toDate(date)
    return `${format(resolvedDate, 'yyyy/MM/dd', { locale: zhCN })} ${formatChineseWeekday(resolvedDate)} ${format(resolvedDate, 'HH:mm', { locale: zhCN })}`
}
