import { describe, expect, it } from 'vitest'
import { parseMentionUrl } from './mention-chip'

describe('parseMentionUrl', () => {
    it('normalizes canonical mention entity types to chip types', () => {
        expect(parseMentionUrl('mention://document/doc_1/%E6%96%87%E6%A1%A3')).toEqual({
            type: 'doc',
            id: 'doc_1',
            label: '文档',
        })
        expect(parseMentionUrl('mention://user/user_1/Alan')).toEqual({
            type: 'member',
            id: 'user_1',
            label: 'Alan',
        })
    })

    it('decodes encoded ids and labels', () => {
        expect(parseMentionUrl('mention://project/project%2F1/%E6%BC%A2%E5%AD%97')).toEqual({
            type: 'project',
            id: 'project/1',
            label: '漢字',
        })
    })
})
