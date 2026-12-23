import { describe, expect, it } from 'vitest'
import {
  mapPriorityText,
  mapStatusText,
  normalizeTaskTitleForSubtask,
  parseDateTimeInput,
  shouldPreserveExplicitSubtaskTitle,
} from './task-input-parsers'

describe('task-input-parsers', () => {
  describe('mapPriorityText', () => {
    it('maps common priority phrases', () => {
      expect(mapPriorityText('P0')).toBe('URGENT')
      expect(mapPriorityText('紧急')).toBe('URGENT')
      expect(mapPriorityText('P1')).toBe('HIGH')
      expect(mapPriorityText('高')).toBe('HIGH')
      expect(mapPriorityText('P2')).toBe('MEDIUM')
      expect(mapPriorityText('中')).toBe('MEDIUM')
      expect(mapPriorityText('P3')).toBe('LOW')
      expect(mapPriorityText('低')).toBe('LOW')
      expect(mapPriorityText('不设')).toBe('NONE')
      expect(mapPriorityText('')).toBeUndefined()
    })
  })

  describe('mapStatusText', () => {
    it('maps common status phrases', () => {
      expect(mapStatusText('待办')).toBe('TODO')
      expect(mapStatusText('未开始')).toBe('TODO')
      expect(mapStatusText('进行中')).toBe('IN_PROGRESS')
      expect(mapStatusText('处理中')).toBe('IN_PROGRESS')
      expect(mapStatusText('完成')).toBe('DONE')
      expect(mapStatusText('已完成')).toBe('DONE')
      expect(mapStatusText('归档')).toBe('ARCHIVED')
      expect(mapStatusText('')).toBeUndefined()
    })
  })

  describe('parseDateTimeInput', () => {
    const baseNow = new Date(2026, 0, 20, 12, 0, 0, 0) // 2026-01-20 12:00 local

    it('parses ISO datetime', () => {
      const d = parseDateTimeInput('2026-01-22T09:30:00.000Z', { now: baseNow, defaultHour: 18 })
      expect(d?.toISOString()).toBe('2026-01-22T09:30:00.000Z')
    })

    it('parses relative day phrases', () => {
      const d = parseDateTimeInput('明天下午5点', { now: baseNow, defaultHour: 18 })
      expect(d).not.toBeNull()
      expect(d!.getFullYear()).toBe(2026)
      expect(d!.getMonth()).toBe(0)
      expect(d!.getDate()).toBe(21)
      expect(d!.getHours()).toBe(17)
      expect(d!.getMinutes()).toBe(0)
    })

    it('parses weekday phrases', () => {
      const d = parseDateTimeInput('下周三 10点', { now: baseNow, defaultHour: 18 })
      expect(d).not.toBeNull()
      expect(d!.getHours()).toBe(10)
      expect(d!.getMinutes()).toBe(0)
    })

    it('parses time-only phrases as today', () => {
      const d = parseDateTimeInput('下午7点', { now: baseNow, defaultHour: 18 })
      expect(d).not.toBeNull()
      expect(d!.getFullYear()).toBe(2026)
      expect(d!.getMonth()).toBe(0)
      expect(d!.getDate()).toBe(20)
      expect(d!.getHours()).toBe(19)
      expect(d!.getMinutes()).toBe(0)
    })

    it('parses chinese ymd', () => {
      const d = parseDateTimeInput('2026年2月3日 14:20', { now: baseNow, defaultHour: 18 })
      expect(d).not.toBeNull()
      expect(d!.getFullYear()).toBe(2026)
      expect(d!.getMonth()).toBe(1)
      expect(d!.getDate()).toBe(3)
      expect(d!.getHours()).toBe(14)
      expect(d!.getMinutes()).toBe(20)
    })
  })

  describe('normalizeTaskTitleForSubtask', () => {
    it('removes subtask suffix', () => {
      expect(normalizeTaskTitleForSubtask('准备工作的子任务')).toBe('准备工作')
      expect(normalizeTaskTitleForSubtask('准备工作子任务')).toBe('准备工作')
    })

    it('keeps original if empty after normalization', () => {
      expect(normalizeTaskTitleForSubtask('子任务')).toBe('子任务')
      expect(normalizeTaskTitleForSubtask('')).toBe('')
    })
  })

  describe('shouldPreserveExplicitSubtaskTitle', () => {
    it('preserves a title explicitly provided after a colon', () => {
      expect(
        shouldPreserveExplicitSubtaskTitle(
          '测试任务2的子任务',
          '在测试测试任务下添加子任务：测试任务2的子任务'
        )
      ).toBe(true)
    })

    it('preserves a quoted title', () => {
      expect(
        shouldPreserveExplicitSubtaskTitle(
          '准备工作的子任务',
          '给当前任务添加子任务「准备工作的子任务」'
        )
      ).toBe(true)
    })

    it('does not preserve unbounded spoken task descriptions', () => {
      expect(
        shouldPreserveExplicitSubtaskTitle(
          '准备工作的子任务',
          '给他新建一个准备工作的子任务'
        )
      ).toBe(false)
    })
  })

})
