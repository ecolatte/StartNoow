import { describe, expect, it } from 'vitest'
import { createKnowledgeChunks } from './chunker'

describe('createKnowledgeChunks', () => {
  it('preserves source metadata when creating chunks', () => {
    const chunks = createKnowledgeChunks([
      {
        sectionTitle: '合同条款',
        pageNumber: 2,
        content: '第一条 服务范围。\n第二条 交付标准。',
      },
    ])

    expect(chunks.length).toBeGreaterThan(0)
    expect(chunks[0]).toMatchObject({
      chunkIndex: 0,
      sectionTitle: '合同条款',
      pageNumber: 2,
    })
    expect(chunks[0].content).toContain('服务范围')
  })

  it('keeps each PDF page attached to its chunk metadata', () => {
    const chunks = createKnowledgeChunks([
      {
        sectionTitle: 'PDF 第 1 页',
        pageNumber: 1,
        content: '第一页介绍企业背景。',
      },
      {
        sectionTitle: 'PDF 第 2 页',
        pageNumber: 2,
        content: '第二页介绍服务范围。',
      },
    ])

    expect(chunks).toHaveLength(2)
    expect(chunks[0]).toMatchObject({
      chunkIndex: 0,
      sectionTitle: 'PDF 第 1 页',
      pageNumber: 1,
    })
    expect(chunks[1]).toMatchObject({
      chunkIndex: 1,
      sectionTitle: 'PDF 第 2 页',
      pageNumber: 2,
    })
  })

  it('returns no chunks for blank sections', () => {
    const chunks = createKnowledgeChunks([{ content: '   \n\n  ' }])

    expect(chunks).toEqual([])
  })
})
