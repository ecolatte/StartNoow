import { describe, expect, it } from 'vitest'
import { decodeMentionMarkdown, encodeMentionMarkdown, renderMentionMarkdownToSegments } from '@/lib/mention-markdown'

describe('mention-markdown', () => {
    it('encodes selected mentions into markdown links', () => {
        const result = encodeMentionMarkdown('请 @同事乙 看一下任务', [
            {
                id: 'user_2',
                type: 'member',
                name: '同事乙',
            },
        ])

        expect(result).toContain('[同事乙](mention://member/user_2/%E5%90%8C%E4%BA%8B%E4%B9%99)')
    })

    it('decodes markdown links back to editor text and entities', () => {
        const result = decodeMentionMarkdown('请 [同事乙](mention://member/user_2/%E5%90%8C%E4%BA%8B%E4%B9%99) 看一下任务')

        expect(result.text).toBe('请 @同事乙 看一下任务')
        expect(result.mentionedEntities).toEqual([
            {
                id: 'user_2',
                type: 'member',
                name: '同事乙',
            },
        ])
    })

    it('renders markdown links to segmented content', () => {
        const result = renderMentionMarkdownToSegments('Hi [周报](mention://doc/doc_1/%E5%91%A8%E6%8A%A5)')

        expect(result).toEqual([
            { type: 'text', value: 'Hi ' },
            {
                type: 'mention',
                value: '周报',
                mentionType: 'document',
                mentionId: 'doc_1',
            },
        ])
    })
})
