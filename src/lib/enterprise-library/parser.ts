import mammoth from 'mammoth'
import * as XLSX from 'xlsx'
import JSZip from 'jszip'
import { createRequire } from 'module'
import { ENTERPRISE_LIBRARY_LIMITS } from './config'
import { ensurePdfParseWorkerConfigured } from '@/lib/pdf-parse-worker'
import type { ParsedKnowledgeDocument, ParsedKnowledgeSection } from './types'

const nodeRequire = createRequire(import.meta.url)

function normalizeText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
}

function truncateExtractedText(text: string): string {
  if (text.length <= ENTERPRISE_LIBRARY_LIMITS.maxExtractedTextLength) {
    return text
  }
  return `${text.slice(0, ENTERPRISE_LIBRARY_LIMITS.maxExtractedTextLength)}\n\n...（内容已截断）`
}

function createSingleSection(text: string, sectionTitle?: string): ParsedKnowledgeDocument {
  const normalized = truncateExtractedText(normalizeText(text))
  return {
    text: normalized,
    sections: normalized ? [{ content: normalized, sectionTitle }] : [],
  }
}

async function parsePdf(buffer: Buffer): Promise<ParsedKnowledgeDocument> {
  ensurePdfParseWorkerConfigured()
  const { PDFParse } = nodeRequire('pdf-parse') as typeof import('pdf-parse')
  const parser = new PDFParse({ data: buffer })
  try {
    const result = await parser.getText()
    const sections: ParsedKnowledgeSection[] = []

    for (const page of result.pages) {
      const content = normalizeText(page.text || '')
      if (content) {
        sections.push({
          content,
          pageNumber: page.num,
          sectionTitle: `PDF 第 ${page.num} 页`,
        })
      }
    }

    const text = truncateExtractedText(
      sections.length > 0
        ? sections.map((section) => section.content).join('\n\n---\n\n')
        : normalizeText(result.text || '')
    )

    if (sections.length === 0) {
      return createSingleSection(text, 'PDF 文本')
    }

    return {
      text,
      sections,
      metadata: {
        totalPages: result.total,
      },
    }
  } finally {
    await parser.destroy()
  }
}

async function parseDocx(buffer: Buffer): Promise<ParsedKnowledgeDocument> {
  const result = await mammoth.extractRawText({ buffer })
  return createSingleSection(result.value || '', 'Word 文本')
}

async function parseXlsx(buffer: Buffer): Promise<ParsedKnowledgeDocument> {
  const workbook = XLSX.read(buffer, { type: 'buffer' })
  const sections: ParsedKnowledgeSection[] = []

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: false,
    })
    const previewRows = rows.slice(0, 250)
    const markdown = previewRows.length > 0
      ? XLSX.utils.sheet_to_csv(sheet).split('\n').slice(0, 250).join('\n')
      : ''

    const suffix = rows.length > previewRows.length
      ? `\n\n...（${sheetName} 已截取前 ${previewRows.length} 行，共 ${rows.length} 行）`
      : ''
    const content = normalizeText([`Sheet: ${sheetName}`, markdown, suffix].filter(Boolean).join('\n\n'))

    if (content) {
      sections.push({
        content,
        sheetName,
        sectionTitle: sheetName,
        metadata: {
          totalRows: rows.length,
          truncated: rows.length > previewRows.length,
        },
      })
    }
  }

  const text = truncateExtractedText(sections.map((section) => section.content).join('\n\n---\n\n'))
  return { text, sections }
}

function stripXmlTags(xml: string): string {
  return xml
    .replace(/<a:br\/>/g, '\n')
    .replace(/<\/a:p>/g, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim()
}

async function parsePptx(buffer: Buffer): Promise<ParsedKnowledgeDocument> {
  const zip = await JSZip.loadAsync(buffer)
  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const left = Number(a.match(/slide(\d+)\.xml/)?.[1] ?? 0)
      const right = Number(b.match(/slide(\d+)\.xml/)?.[1] ?? 0)
      return left - right
    })

  const sections: ParsedKnowledgeSection[] = []

  for (const entry of slideEntries) {
    const slideNumber = Number(entry.match(/slide(\d+)\.xml/)?.[1] ?? sections.length + 1)
    const xml = await zip.files[entry].async('text')
    const content = normalizeText(stripXmlTags(xml))

    if (content) {
      sections.push({
        content: `Slide ${slideNumber}\n\n${content}`,
        slideNumber,
        sectionTitle: `Slide ${slideNumber}`,
      })
    }
  }

  const text = truncateExtractedText(sections.map((section) => section.content).join('\n\n---\n\n'))
  return { text, sections }
}

function parseImage(ext: string): ParsedKnowledgeDocument {
  return {
    text: '',
    sections: [],
    metadata: {
      imageExt: ext,
      ocrReserved: true,
      visionSummaryReserved: true,
    },
  }
}

export async function parseEnterpriseLibraryFile(input: {
  buffer: Buffer
  ext: string
  mimeType: string
  originalName: string
}): Promise<ParsedKnowledgeDocument> {
  const ext = input.ext.toLowerCase()

  if (ext === 'txt' || ext === 'md') {
    return createSingleSection(input.buffer.toString('utf8'), ext === 'md' ? 'Markdown 文本' : '文本')
  }

  if (ext === 'pdf') {
    return parsePdf(input.buffer)
  }

  if (ext === 'docx') {
    return parseDocx(input.buffer)
  }

  if (ext === 'xlsx') {
    return parseXlsx(input.buffer)
  }

  if (ext === 'pptx') {
    return parsePptx(input.buffer)
  }

  if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
    return parseImage(ext)
  }

  throw new Error('这个文件暂不支持')
}
