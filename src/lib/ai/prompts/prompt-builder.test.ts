import { describe, expect, it } from 'vitest'

import {
    buildAiMemberInterventionSection,
    buildContextSection,
    buildSystemPrompt,
} from './prompt-builder'

describe('buildAiMemberInterventionSection', () => {
    it('returns empty when there is no agent mention context', () => {
        expect(buildAiMemberInterventionSection([
            {
                type: 'project',
                id: 'project_1',
                name: 'Apollo',
                data: {
                    status: 'STARTED',
                },
            },
        ])).toBe('')
    })

    it('builds a real intervention section for mentioned ai members', () => {
        const section = buildAiMemberInterventionSection([
            {
                type: 'agent',
                id: 'ai_pm',
                name: '陆行舟',
                data: {
                    roleTitle: 'AI项目经理',
                    description: '负责项目规划、跟踪与调整',
                },
            },
        ])

        expect(section).toContain('##智能成员介入请求')
        expect(section).toContain('通过 @智能成员 发起真实介入请求')
        expect(section).toContain('陆行舟')
        expect(section).toContain('岗位：AI项目经理')
        expect(section).toContain('职责：负责项目规划、跟踪与调整')
    })
})

describe('prompt builder ai member intervention integration', () => {
    const entityContexts = [
        {
            type: 'agent' as const,
            id: 'ai_pm',
            name: '陆行舟',
            data: {
                roleTitle: 'AI项目经理',
                description: '负责项目规划、跟踪与调整',
            },
        },
    ]

    it('injects the ai member intervention section into system prompt', () => {
        const prompt = buildSystemPrompt({
            entityContexts,
        })

        expect(prompt).toContain('## 用户引用的实体数据')
        expect(prompt).toContain('##智能成员介入请求')
        expect(prompt).toContain('陆行舟')
    })

    it('injects the ai member intervention section into sub-agent context sections', () => {
        const section = buildContextSection({
            entityContexts,
        })

        expect(section).toContain('## 用户引用的实体')
        expect(section).toContain('##智能成员介入请求')
        expect(section).toContain('陆行舟')
    })
})
