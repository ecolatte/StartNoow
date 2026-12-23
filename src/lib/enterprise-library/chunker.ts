import { ENTERPRISE_LIBRARY_LIMITS } from './config'
import type { KnowledgeChunkInput, ParsedKnowledgeSection } from './types'

function countApproxTokens(text: string): number {
  return Math.ceil(text.trim().length / 4)
}

function splitLongText(text: string, maxLength: number, overlap: number): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return []
  if (normalized.length <= maxLength) return [normalized]

  const chunks: string[] = []
  let start = 0

  while (start < normalized.length) {
    const end = Math.min(start + maxLength, normalized.length)
    const slice = normalized.slice(start, end)
    const lastParagraphBreak = slice.lastIndexOf('\n\n')
    const lastSentenceBreak = Math.max(slice.lastIndexOf('。'), slice.lastIndexOf('.'), slice.lastIndexOf('\n'))

    let actualEnd = end
    if (end < normalized.length) {
      const localBreak = lastParagraphBreak > maxLength * 0.45
        ? lastParagraphBreak
        : lastSentenceBreak > maxLength * 0.45
          ? lastSentenceBreak + 1
          : -1

      if (localBreak > 0) {
        actualEnd = start + localBreak
      }
    }

    const content = normalized.slice(start, actualEnd).trim()
    if (content) {
      chunks.push(content)
    }

    if (actualEnd >= normalized.length) break
    start = Math.max(actualEnd - overlap, start + 1)
  }

  return chunks
}

export function createKnowledgeChunks(
  sections: ParsedKnowledgeSection[],
  options?: {
    chunkSize?: number
    chunkOverlap?: number
  }
): KnowledgeChunkInput[] {
  const chunkSize = options?.chunkSize ?? ENTERPRISE_LIBRARY_LIMITS.chunkSize
  const chunkOverlap = options?.chunkOverlap ?? ENTERPRISE_LIBRARY_LIMITS.chunkOverlap
  const chunks: KnowledgeChunkInput[] = []

  for (const section of sections) {
    const sectionChunks = splitLongText(section.content, chunkSize, chunkOverlap)

    for (const content of sectionChunks) {
      chunks.push({
        content,
        chunkIndex: chunks.length,
        sectionTitle: section.sectionTitle,
        pageNumber: section.pageNumber,
        sheetName: section.sheetName,
        slideNumber: section.slideNumber,
        metadata: section.metadata,
      })
    }
  }

  return chunks.map((chunk, index) => ({
    ...chunk,
    chunkIndex: index,
  }))
}

export function getApproxTokenCount(text: string): number {
  return countApproxTokens(text)
}

