import { describe, expect, it } from 'vitest'

import { PREDEFINED_ROLES } from './loader'

describe('project-manager role prompt', () => {
  it('instructs the model to summarize project descriptions for long-term project context', () => {
    const projectManager = PREDEFINED_ROLES.find((role) => role.id === 'project-manager')

    expect(projectManager?.systemPrompt).toContain('面向后续查阅的项目总结')
    expect(projectManager?.systemPrompt).toContain('用户原话已经准确')
    expect(projectManager?.systemPrompt).toContain('支持 HTML 富文本')
  })
})
