import { addDays, addWeeks, startOfWeek } from 'date-fns'

function isValidDate(date: Date): boolean {
  return date instanceof Date && !Number.isNaN(date.getTime())
}

function clampHour(hour: number): number {
  if (Number.isNaN(hour)) return 0
  return Math.min(23, Math.max(0, hour))
}

function clampMinute(minute: number): number {
  if (Number.isNaN(minute)) return 0
  return Math.min(59, Math.max(0, minute))
}

function applyMeridiem(baseHour: number, meridiem?: string): number {
  let hour = baseHour
  if (!meridiem) return hour

  const isPm =
    meridiem.includes('下午') ||
    meridiem.includes('晚上') ||
    meridiem.includes('傍晚') ||
    meridiem.includes('夜里')

  const isAm = meridiem.includes('上午') || meridiem.includes('早上') || meridiem.includes('凌晨')
  const isNoon = meridiem.includes('中午')

  if (isPm && hour < 12) hour += 12
  if (isNoon && hour < 11) hour += 12
  if (isAm && hour === 12) hour = 0

  return hour
}

function extractTime(text: string): { hour?: number; minute?: number; meridiem?: string } {
  const meridiemMatch = text.match(/(凌晨|早上|上午|中午|下午|傍晚|晚上|夜里)/)
  const meridiem = meridiemMatch?.[1]

  const hm = text.match(/(\d{1,2})\s*:\s*(\d{1,2})/)
  if (hm) {
    const hour = applyMeridiem(parseInt(hm[1], 10), meridiem)
    const minute = parseInt(hm[2], 10)
    return { hour, minute, meridiem }
  }

  const dot = text.match(/(\d{1,2})\s*(点|时)(?:\s*(\d{1,2}))?\s*(分)?/)
  if (dot) {
    const hour = applyMeridiem(parseInt(dot[1], 10), meridiem)
    const minute = dot[3] ? parseInt(dot[3], 10) : 0
    return { hour, minute, meridiem }
  }

  return { meridiem }
}

function weekdayIndex(ch: string): number | null {
  const map: Record<string, number> = {
    一: 0,
    二: 1,
    三: 2,
    四: 3,
    五: 4,
    六: 5,
    日: 6,
    天: 6,
  }
  return map[ch] ?? null
}

export function mapPriorityText(priorityText?: string | null) {
  if (!priorityText) return undefined
  const t = String(priorityText).trim().toLowerCase()
  if (!t) return undefined

  if (/(p0|紧急|最高|立刻|马上|urgent)/i.test(t)) return 'URGENT' as const
  if (/(p1|高|high|重要)/i.test(t)) return 'HIGH' as const
  if (/(p2|中|medium|一般)/i.test(t)) return 'MEDIUM' as const
  if (/(p3|低|low|不急)/i.test(t)) return 'LOW' as const
  if (/(none|无|不设)/i.test(t)) return 'NONE' as const
  return undefined
}

export function mapStatusText(statusText?: string | null) {
  if (!statusText) return undefined
  const t = String(statusText).trim().toLowerCase()
  if (!t) return undefined

  if (/(backlog|待规划|排期|需求池)/i.test(t)) return 'BACKLOG' as const
  if (/(todo|待办|未开始)/i.test(t)) return 'TODO' as const
  if (/(in[_\\s-]?progress|进行中|正在做|处理中)/i.test(t)) return 'IN_PROGRESS' as const
  if (/(done|完成|已完成|结束)/i.test(t)) return 'DONE' as const
  if (/(archived|归档)/i.test(t)) return 'ARCHIVED' as const
  return undefined
}

export function normalizeTaskTitleForSubtask(title: string): string {
  const original = String(title ?? '').trim()
  if (!original) return original

  // 规范空白 & 去尾部标点
  let normalized = original.replace(/\s+/g, ' ').replace(/[，,。.!！？?、\s]+$/g, '').trim()

  // 去掉常见尾缀（只做“尾缀”处理，避免误伤标题主体）
  normalized = normalized.replace(/(的)?子任务$/g, '').trim()

  // 兜底：如果被清空，保留原始标题（宁可不改也不写空标题）
  return normalized || original
}

export function shouldPreserveExplicitSubtaskTitle(title: string, rawUserMessage?: string | null): boolean {
  const normalizedTitle = String(title ?? '').trim()
  const message = String(rawUserMessage ?? '').trim()
  if (!normalizedTitle || !message) return false

  const escapedTitle = normalizedTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const delimitedTitlePatterns = [
    new RegExp(`[：:]\\s*[「"“']?${escapedTitle}[」"”']?\\s*$`),
    new RegExp(`[「"“']${escapedTitle}[」"”']`),
  ]

  return delimitedTitlePatterns.some((pattern) => pattern.test(message))
}

export function parseDateTimeInput(
  raw: string,
  options: { now?: Date; defaultHour: number; defaultMinute?: number }
): Date | null {
  const input = String(raw ?? '').trim()
  if (!input) return null

  const now = options.now ?? new Date()
  const direct = new Date(input)
  if (isValidDate(direct)) return direct

  const timeExtract = extractTime(input)
  const { hour: extractedHour, minute: extractedMinute } = timeExtract
  const hour = clampHour(extractedHour ?? options.defaultHour)
  const minute = clampMinute(extractedMinute ?? options.defaultMinute ?? 0)

  // yyyy-mm-dd
  const ymd = input.match(/(\d{4})\s*[-/]\s*(\d{1,2})\s*[-/]\s*(\d{1,2})/)
  if (ymd) {
    const year = parseInt(ymd[1], 10)
    const month = parseInt(ymd[2], 10)
    const day = parseInt(ymd[3], 10)
    const date = new Date(year, month - 1, day, hour, minute, 0, 0)
    return isValidDate(date) ? date : null
  }

  // yyyy年m月d日 / m月d日
  const ymdCn = input.match(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*(?:日|号)?/)
  if (ymdCn) {
    const year = ymdCn[1] ? parseInt(ymdCn[1], 10) : now.getFullYear()
    const month = parseInt(ymdCn[2], 10)
    const day = parseInt(ymdCn[3], 10)
    const date = new Date(year, month - 1, day, hour, minute, 0, 0)
    return isValidDate(date) ? date : null
  }

  // 今天/明天/后天/大后天
  const relative = input.match(/(今天|明天|后天|大后天)/)
  if (relative) {
    const offset =
      relative[1] === '今天'
        ? 0
        : relative[1] === '明天'
          ? 1
          : relative[1] === '后天'
            ? 2
            : 3
    const base = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), offset)
    base.setHours(hour, minute, 0, 0)
    return base
  }

  // (这周|本周|下周|下下周)周X / 星期X
  const week = input.match(/(这周|本周|下周|下下周)?\s*(?:周|星期)\s*([一二三四五六日天])/)
  if (week) {
    const weekToken = week[1] ?? '本周'
    const weekOffset = weekToken === '下周' ? 1 : weekToken === '下下周' ? 2 : 0
    const idx = weekdayIndex(week[2])
    if (idx === null) return null

    const start = startOfWeek(now, { weekStartsOn: 1 })
    const target = addDays(addWeeks(start, weekOffset), idx)
    target.setHours(hour, minute, 0, 0)
    return target
  }

  // m-d / m/d (assume current year)
  const md = input.match(/(^|\\D)(\d{1,2})\s*[-/]\s*(\d{1,2})(\\D|$)/)
  if (md) {
    const month = parseInt(md[2], 10)
    const day = parseInt(md[3], 10)
    const date = new Date(now.getFullYear(), month - 1, day, hour, minute, 0, 0)
    return isValidDate(date) ? date : null
  }

  // 仅时间（如“下午7点”）：默认今天
  if (extractedHour !== undefined) {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0)
    return isValidDate(base) ? base : null
  }

  return null
}
