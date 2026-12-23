import { describe, expect, it } from 'vitest'
import { buildMentionTargetPath } from '@/lib/mention-notifications'
import { diffAddedAgentMentionIds, diffAddedMemberMentionIds, extractMentionsFromContent } from '@/lib/mention-extraction'

describe('mention extraction', () => {
    it('extracts member mentions from tiptap json', () => {
        const content = {
            type: 'doc',
            content: [
                {
                    type: 'paragraph',
                    content: [
                        {
                            type: 'mention',
                            attrs: {
                                id: 'user_1',
                                type: 'member',
                                label: 'Alan',
                            },
                        },
                    ],
                },
            ],
        }

        expect(extractMentionsFromContent(content)).toEqual([
            { id: 'user_1', type: 'member', label: 'Alan' },
        ])
    })

    it('extracts member mentions from editor html', () => {
        const content = '<p>Hello <span class="mention mention-person" data-mention="" data-id="user_2" data-label="Mia" data-type="member">Mia</span></p>'

        expect(extractMentionsFromContent(content)).toEqual([
            { id: 'user_2', type: 'member', label: 'Mia' },
        ])
    })

    it('only returns newly added member mentions', () => {
        const previous = '<p><span class="mention" data-mention="" data-id="user_1" data-label="Alan" data-type="member">Alan</span></p>'
        const next = '<p><span class="mention" data-mention="" data-id="user_1" data-label="Alan" data-type="member">Alan</span><span class="mention" data-mention="" data-id="user_2" data-label="Mia" data-type="member">Mia</span></p>'

        expect(diffAddedMemberMentionIds(previous, next)).toEqual(['user_2'])
    })

    it('only returns newly added agent mentions', () => {
        const previous = '请 [项目经理](mention://agent/ai_pm/%E9%A1%B9%E7%9B%AE%E7%BB%8F%E7%90%86) 看一下'
        const next = `${previous}，再请 [运营专员](mention://agent/ai_ops/%E8%BF%90%E8%90%A5%E4%B8%93%E5%91%98) 补充说明`

        expect(diffAddedAgentMentionIds(previous, next)).toEqual(['ai_ops'])
    })
})

describe('mention target path', () => {
    it('builds project update comment deep links', () => {
        expect(buildMentionTargetPath({
            kind: 'project-update-comment',
            workspaceId: 'ws_1',
            projectId: 'project_1',
            projectName: 'Apollo',
            updateId: 'update_1',
            commentId: 'comment_1',
        })).toBe('/dashboard?view=project&id=project_1&tab=updates&updateId=update_1&commentId=comment_1')
    })
})
