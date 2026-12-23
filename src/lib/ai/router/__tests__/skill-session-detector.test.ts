import { describe, it, expect } from 'vitest'
import {
  detectSkillSession,
  getSkillSessionIntent,
  getSessionIntentForSkillId,
} from '../skill-session-detector'

type DetectorMessage = Parameters<typeof detectSkillSession>[0][number]

describe('SkillSessionDetector', () => {
  it('keeps project-manager session when assistant asks for planning confirmation', () => {
    const messages = [
      { role: 'user', content: '这是一个关于记忆记录和对话的 iOS App。' },
      {
        role: 'assistant',
        content: `🎯 项目规划：记忆对话助手

1. 需求分析阶段
2. 核心开发阶段
3. 测试优化阶段

这个规划可以吗？确认后我立即创建。`,
      },
      { role: 'user', content: '测试优化阶段中增加一个灰度测试任务' },
    ] satisfies DetectorMessage[]

    const result = detectSkillSession(messages)

    expect(result.isActive).toBe(true)
    expect(result.skillId).toBe('project-manager')
  })

  it('does not force project-manager for ordinary asking message', () => {
    const messages = [
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '今天想做什么？' },
      { role: 'user', content: '帮我建一个任务' },
    ] satisfies DetectorMessage[]

    const result = detectSkillSession(messages)

    expect(result.isActive).toBe(false)
  })

  it('does not resume removed project planner tool-call sessions', () => {
    const removedPlannerToolName = ['skill', 'project', 'planner'].join('_')
    const messages = [
      { role: 'user', content: '帮我规划一个项目' },
      {
        role: 'assistant',
        tool_calls: [
          {
            function: {
              name: removedPlannerToolName,
              arguments: '{}',
            },
          },
        ],
      },
      { role: 'assistant', content: '这个规划可以吗？' },
      { role: 'user', content: '继续' },
    ] satisfies DetectorMessage[]

    const result = detectSkillSession(messages)

    expect(result.isActive).toBe(true)
    expect(result.skillId).toBe('project-manager')
    expect(result.skillToolName).toBeUndefined()
  })

  it('keeps session when trigger message is older than 6 turns', () => {
    const messages = [
      { role: 'user', content: '帮我规划一个 iOS 项目' },
      { role: 'assistant', content: '好的，我先给你一个规划草案。' },
      { role: 'user', content: '目标是提升记忆记录效率。' },
      { role: 'assistant', content: '收到，我会按阶段拆解。' },
      { role: 'user', content: '周期控制在 3 个月。' },
      { role: 'assistant', content: '好的，继续补充关键里程碑。' },
      { role: 'user', content: '已补充。' },
      { role: 'assistant', content: '这个规划可以吗？确认后我立即创建。' },
      { role: 'user', content: '测试阶段加一个灰度测试任务' },
    ] satisfies DetectorMessage[]

    const result = detectSkillSession(messages)

    expect(result.isActive).toBe(true)
    expect(result.skillId).toBe('project-manager')
  })

  it('keeps project-manager session for confirmation reply with active_context wrapper', () => {
    const messages = [
      { role: 'user', content: '帮我规划一个项目' },
      {
        role: 'assistant',
        content: '如果您对这个规划有任何修改意见或需要进一步的细节，请随时告诉我！',
      },
      {
        role: 'user',
        content: '<active_context type="project" id="p_1" name="当前项目" />\n\n没问题',
      },
    ] satisfies DetectorMessage[]

    const result = detectSkillSession(messages)

    expect(result.isActive).toBe(true)
    expect(result.skillId).toBe('project-manager')
  })

  it('keeps project-manager session when assistant is in requirement-collection stage', () => {
    const messages = [
      { role: 'user', content: '帮我规划项目 p85' },
      {
        role: 'assistant',
        content: `好的！为了帮您规划「项目p85」，我需要先了解：

1. 这个项目的核心目标是什么？（比如：开发一个功能/举办一场活动/完成一份报告等）
2. 期望的完成周期是多久？（比如：2周内/本月底前等）

您可以简单描述下，我会据此输出一份规划草案供您确认。`,
      },
      {
        role: 'user',
        content: `<active_context type="project" id="p_85" name="当前项目" />

这是一个自动化社交媒体运营平台，可以根据用户需求进行运营策略的设计，然后根据用户输入的内容完成图文内容的生成，并在小红书平台自动发布，通过浏览器来进行自动化操作，预计2周内完成。`,
      },
    ] satisfies DetectorMessage[]

    const result = detectSkillSession(messages)

    expect(result.isActive).toBe(true)
    expect(result.skillId).toBe('project-manager')
  })

  it('maps project-manager session to project-manager intent', () => {
    const intent = getSkillSessionIntent({
      isActive: true,
      skillId: 'project-manager',
    })

    expect(intent).toEqual({
      l1: 'expert_consultation',
      l2: 'project_management',
    })
  })

  it('maps interrupted project-manager to project-manager resume intent', () => {
    const intent = getSessionIntentForSkillId('project-manager')

    expect(intent).toEqual({
      l1: 'expert_consultation',
      l2: 'project_management',
    })
  })

  it('maps cycle planner aliases to cycle planning intent', () => {
    expect(getSessionIntentForSkillId('cycle-planner')).toEqual({
      l1: 'skill_execution',
      l2: 'cycle_planning',
    })
    expect(getSessionIntentForSkillId('cycle_planner')).toEqual({
      l1: 'skill_execution',
      l2: 'cycle_planning',
    })
  })
})
