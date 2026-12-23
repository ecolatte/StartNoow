'use client'

import './editor.css'

import { useCallback, useEffect, useState, useRef, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useEditor, EditorContent, ReactRenderer } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Typography from '@tiptap/extension-typography'
import Highlight from '@tiptap/extension-highlight'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { Mention } from '@tiptap/extension-mention'
import { TextSelection } from '@tiptap/pm/state'
import tippy, { Instance as TippyInstance } from 'tippy.js'
import { cn } from '@/lib/utils'
import { AICommand } from './ai-bubble-menu'
import { EditorContextMenu } from './context-menu'
import { SlashCommand } from './extensions/slash-command'
import { BlockHandle } from './extensions/block-handle'
import { MentionList, MentionListRef } from './mention-list'
import { MentionMenuAdapter, MentionMenuAdapterRef } from './mention-menu-adapter'
import { DEFAULT_TOAST_DURATION_MS } from '@/lib/toast'
import { TableMenu } from './table-menu'
import Image from '@tiptap/extension-image'
import { DragAndDropImage } from './extensions/drag-and-drop-image'
import { MarkdownPaste } from './extensions/markdown-paste'
import { normalizePastedHtml } from './extensions/paste-html-normalizer'
import {
  onEditorChange,
  onManipulateDocument,
  registerEditorStateGetter,
  emitTriggerAiAgent,
  emitManipulateDocumentResult,
  type EditorChangeEvent,
  type ManipulateDocumentEvent,
  type EditorState,
  SCROLL_EVENTS,
  type ScrollToTextEvent
} from '@/lib/events'
import Fuse from 'fuse.js'
import { marked } from 'marked' // Import marked for Markdown parsing
import { InputRule, wrappingInputRule } from '@tiptap/core'
import Blockquote from '@tiptap/extension-blockquote'
import { TaskCreationPopover } from '@/components/dashboard/task-creation-popover'
import { TaskDetailDialog } from '@/components/task'
import { onTriggerTaskCreator } from '@/lib/events'
import { getTask, type TaskWithSubtasks } from '@/app/actions/task'
import { useUIStore } from '@/stores/ui-store'
import { getEditorLayoutCssVars, type EditorVariant } from './layout'
import { buildTaskDetailUrl } from '@/lib/navigation/task-detail'

// ============================================
// 精准文本定位工具函数
// ============================================

interface TextMatchResult {
  found: boolean
  from: number
  to: number
  matchType: 'exact' | 'normalized' | 'fuzzy' | 'none'
  confidence: number
}

/**
 * 标准化文本：去除空格、换行、标点差异
 * 用于模糊匹配时忽略格式差异
 */
function normalizeText(text: string): string {
  return text
    .replace(/\s+/g, '')  // 移除所有空白
    .replace(/["“\u201C\u201D]/g, '"')  // 统一双引号
    .replace(/['‘\u2018\u2019]/g, "'")  // 统一单引号
    .replace(/[，,]/g, ',')  // 统一逗号
    .replace(/[。.]/g, '.')  // 统一句号
    .replace(/[、]/g, ',')  // 顿号转逗号
    .replace(/[：:]/g, ':')  // 统一冒号
    .replace(/[；;]/g, ';')  // 统一分号
    .replace(/[（(]/g, '(')  // 统一左括号
    .replace(/[）)]/g, ')')  // 统一右括号
    .replace(/[【\[]/g, '[')  // 统一左方括号
    .replace(/[】\]]/g, ']')  // 统一右方括号
    .toLowerCase()
}

/**
 * 提取核心文本内容，移除编号、标点等非核心内容
 * 用于更宽松的模糊匹配
 */
function extractCoreText(text: string): string {
  return text
    .replace(/^[\d一二三四五六七八九十]+[、.．:：)\）]/g, '')  // 移除开头的编号
    .replace(/\s+/g, '')  // 移除空白
    .replace(/[，。、！？：；""''【】（）,.:;!?\[\]()\"']/g, '')  // 移除所有标点
}

/**
 * 在文档中精准定位目标文本
 * 多层匹配策略：精确匹配 → 全文精确 → 全文标准化 → 短子串匹配
 */
function findBestMatchInDoc(
  doc: any,
  targetText: string
): { from: number; to: number; matchType: 'exact' | 'normalized' | 'cross-node' | 'substring' | 'fuzzy' | 'none' } {
  let result: { from: number; to: number; matchType: 'exact' | 'normalized' | 'cross-node' | 'substring' | 'fuzzy' | 'none' } = {
    from: 0,
    to: 0,
    matchType: 'none'
  }

  const fullText = doc.textContent || ''

  // 辅助函数：将全文索引映射到 ProseMirror 位置
  const mapFullTextIndexToPos = (textIndex: number, length: number): { from: number; to: number } | null => {
    let currentTextPos = 0
    let foundFrom = -1
    let foundTo = -1

    doc.descendants((node: any, pos: number) => {
      if (foundTo !== -1) return false

      if (node.isText && node.text) {
        const nodeTextStart = currentTextPos
        const nodeTextEnd = currentTextPos + node.text.length

        // 检查起始位置
        if (foundFrom === -1 && textIndex >= nodeTextStart && textIndex < nodeTextEnd) {
          foundFrom = pos + (textIndex - nodeTextStart)
        }

        // 检查结束位置
        const targetEnd = textIndex + length
        if (foundFrom !== -1 && targetEnd > nodeTextStart && targetEnd <= nodeTextEnd) {
          foundTo = pos + (targetEnd - nodeTextStart)
          return false
        }

        currentTextPos = nodeTextEnd
      }
    })

    if (foundFrom !== -1 && foundTo !== -1) {
      return { from: foundFrom, to: foundTo }
    }
    return null
  }

  // 1. 尝试精确匹配（单节点内）
  doc.descendants((node: any, pos: number) => {
    if (result.matchType !== 'none') return false

    if (node.isText && node.text) {
      const index = node.text.indexOf(targetText)
      if (index !== -1) {
        result = {
          from: pos + index,
          to: pos + index + targetText.length,
          matchType: 'exact'
        }
        return false
      }
    }
  })

  if (result.matchType !== 'none') return result

  // 2. 尝试全文精确匹配（跨节点）
  const fullTextIndex = fullText.indexOf(targetText)
  if (fullTextIndex !== -1) {
    const mapped = mapFullTextIndexToPos(fullTextIndex, targetText.length)
    if (mapped) {
      return { ...mapped, matchType: 'cross-node' }
    }
  }

  // 3. 尝试全文标准化匹配（处理空格、标点差异）
  const normalizedTarget = normalizeText(targetText)
  const normalizedFullText = normalizeText(fullText)

  if (normalizedTarget && normalizedFullText && normalizedTarget.length >= 10) {
    const normalizedIndex = normalizedFullText.indexOf(normalizedTarget)
    if (normalizedIndex !== -1) {
      // 使用更精确的映射方法
      // 创建一个从标准化索引到原始索引的映射
      let origIdx = 0
      let normIdx = 0
      const origToNorm: number[] = []

      for (let i = 0; i < fullText.length; i++) {
        origToNorm[i] = normIdx
        const normChar = normalizeText(fullText[i])
        if (normChar.length > 0) {
          normIdx += normChar.length
        }
      }
      origToNorm[fullText.length] = normIdx

      // 找到标准化索引对应的原始起始和结束位置
      let origStart = -1
      let origEnd = -1

      for (let i = 0; i < origToNorm.length; i++) {
        if (origStart === -1 && origToNorm[i] >= normalizedIndex) {
          origStart = i
        }
        if (origToNorm[i] >= normalizedIndex + normalizedTarget.length) {
          origEnd = i
          break
        }
      }

      if (origStart !== -1 && origEnd !== -1 && origEnd > origStart) {
        const mapped = mapFullTextIndexToPos(origStart, origEnd - origStart)
        if (mapped) {
          return { ...mapped, matchType: 'normalized' }
        }
      }
    }
  }

  // 4. 核心文本匹配（忽略所有标点和编号）
  const coreTarget = extractCoreText(targetText)
  if (coreTarget.length >= 8) {
    // 在全文中搜索核心文本片段
    const coreFullText = extractCoreText(fullText)
    const coreIndex = coreFullText.indexOf(coreTarget.substring(0, Math.min(20, coreTarget.length)))

    if (coreIndex !== -1) {
      // 映射回原始位置 - 使用类似方法
      let origIdx = 0
      let coreIdx = 0

      for (let i = 0; i < fullText.length && origIdx === 0; i++) {
        const charCore = extractCoreText(fullText.substring(0, i + 1)).length
        if (charCore >= coreIndex) {
          origIdx = Math.max(0, i - 5) // 向前扩展一点
        }
      }

      // 向后找到目标文本长度的位置
      let endIdx = origIdx
      let matchedCoreLen = 0
      while (endIdx < fullText.length && matchedCoreLen < coreTarget.length) {
        const c = fullText[endIdx]
        if (!/[，。、！？：；""''【】（）,.:;!?\[\]()"'\s]/.test(c)) {
          matchedCoreLen++
        }
        endIdx++
      }

      // 扩展到完整句子
      while (endIdx < fullText.length && !/[。！？\n]/.test(fullText[endIdx])) {
        endIdx++
      }

      const mapped = mapFullTextIndexToPos(origIdx, endIdx - origIdx)
      if (mapped) {
        return { ...mapped, matchType: 'normalized' }
      }
    }
  }

  // 5. 滑动窗口匹配 - 提取目标文本中的关键短语进行搜索
  // 跳过可能的编号，提取第一个有意义的短语
  const cleanTarget = targetText.replace(/^[\d一二三四五六七八九十]+[、.．:：)\）]\s*/g, '')
  const firstMeaningfulChars = cleanTarget.substring(0, 15)

  if (firstMeaningfulChars.length >= 6) {
    const searchIndex = fullText.indexOf(firstMeaningfulChars)
    if (searchIndex !== -1) {
      // 向前找到行/句子开头
      let sentenceStart = searchIndex
      while (sentenceStart > 0 && !/[。！？\n]/.test(fullText[sentenceStart - 1])) {
        sentenceStart--
      }

      // 向后找到行/句子结尾，但限制长度
      let sentenceEnd = searchIndex + firstMeaningfulChars.length
      const maxEnd = Math.min(fullText.length, sentenceEnd + targetText.length)
      while (sentenceEnd < maxEnd && !/[。！？\n]/.test(fullText[sentenceEnd])) {
        sentenceEnd++
      }

      const mapped = mapFullTextIndexToPos(sentenceStart, sentenceEnd - sentenceStart)
      if (mapped) {
        return { ...mapped, matchType: 'substring' }
      }
    }
  }

  // 6. 尝试短子串匹配（取目标文本的前10-15个关键字符）
  // 提取不含标点的关键词
  const keyChars = targetText.replace(/[，。、！？：；""''【】（）\s]/g, '').substring(0, 15)
  if (keyChars.length >= 8) {
    const keyIndex = fullText.indexOf(keyChars)
    if (keyIndex !== -1) {
      // 扩展匹配范围到整个句子或段落
      let sentenceStart = keyIndex
      let sentenceEnd = keyIndex + keyChars.length

      // 向前找句子开头（逗号、句号、换行）
      while (sentenceStart > 0 && !/[。！？\n]/.test(fullText[sentenceStart - 1])) {
        sentenceStart--
      }

      // 向后找句子结尾
      while (sentenceEnd < fullText.length && !/[。！？\n]/.test(fullText[sentenceEnd])) {
        sentenceEnd++
      }

      const mapped = mapFullTextIndexToPos(sentenceStart, sentenceEnd - sentenceStart)
      if (mapped) {
        return { ...mapped, matchType: 'substring' }
      }
    }
  }

  // 7. 最后尝试：取前8个字符进行模糊搜索
  const shortPrefix = targetText.substring(0, 8)
  const prefixIndex = fullText.indexOf(shortPrefix)
  if (prefixIndex !== -1) {
    // 匹配到前缀后，扩展到句号或换行
    let endIndex = prefixIndex + shortPrefix.length
    while (endIndex < fullText.length && !/[。！？\n]/.test(fullText[endIndex])) {
      endIndex++
    }

    const mapped = mapFullTextIndexToPos(prefixIndex, endIndex - prefixIndex)
    if (mapped) {
      return { ...mapped, matchType: 'fuzzy' }
    }
  }

  return result
}

/**
 * 查找文档中所有匹配项的位置
 * 使用 ProseMirror 原生 API 遍历文档，确保位置准确
 * @param doc ProseMirror 文档节点
 * @param targetText 要查找的文本
 */
function findAllMatchesInDoc(
  doc: any,
  targetText: string
): { from: number; to: number }[] {
  const matches: { from: number; to: number }[] = []

  // 遍历文档中的所有文本节点
  doc.descendants((node: any, pos: number) => {
    if (node.isText && node.text) {
      const text = node.text as string
      let index = 0
      while ((index = text.indexOf(targetText, index)) !== -1) {
        matches.push({
          from: pos + index,
          to: pos + index + targetText.length,
        })
        index += 1
      }
    }
  })

  return matches
}

/**
 * 将文本分割为句子块
 */
function splitIntoSentences(text: string): { text: string; index: number }[] {
  const sentences: { text: string; index: number }[] = []
  // 按句号、问号、感叹号、换行分割
  const regex = /[^。！？\n]+[。！？\n]?/g
  let match
  while ((match = regex.exec(text)) !== null) {
    const sentence = match[0].trim()
    if (sentence.length > 5) {  // 忽略太短的片段
      sentences.push({ text: sentence, index: match.index })
    }
  }
  return sentences
}

/**
 * 将标准化后的位置映射回原始文本位置
 */
function mapNormalizedToOriginal(
  original: string,
  normalizedStart: number,
  normalizedLength: number
): { from: number; to: number } | null {
  let normalizedPos = 0
  let originalStart = -1
  let originalEnd = -1

  for (let i = 0; i < original.length; i++) {
    const char = original[i]
    const isWhitespace = /\s/.test(char)

    if (!isWhitespace) {
      if (normalizedPos === normalizedStart) {
        originalStart = i
      }
      normalizedPos++
      if (normalizedPos === normalizedStart + normalizedLength) {
        originalEnd = i + 1
        break
      }
    }
  }

  if (originalStart !== -1 && originalEnd !== -1) {
    return { from: originalStart, to: originalEnd }
  }
  return null
}

// API 调用函数
async function processEditorText(command: string, text: string) {
  const res = await fetch('/api/ai-editor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'process', command, text }),
  })
  return res.json()
}

async function aiContinueWriting(context: string) {
  const res = await fetch('/api/ai-editor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'continue', context }),
  })
  return res.json()
}

interface AiEditorProps {
  /** 初始内容 (HTML 字符串或 JSON 对象) */
  content?: string | object
  /** 内容变化回调 */
  onChange?: (html: string, json: any) => void
  /** 额外的 CSS 类名 */
  className?: string
  /** 是否可编辑 */
  editable?: boolean
  /** 是否启用 AI 功能 */
  enableAI?: boolean
  /** 编辑器就绪回调 */
  onEditorReady?: (editor: any) => void
  /** 自定义占位符文本 */
  placeholder?: string
  /** 编辑器最小高度 (如 '200px', '50vh') */
  minHeight?: string
  /** 编辑器最大高度 (如 '600px', '80vh')，设置后会启用滚动 */
  maxHeight?: string
  /** 是否显示工具栏 (仅在 variant='full' 时有效) */
  showToolbar?: boolean
  /** 编辑器样式变体 */
  variant?: EditorVariant
  /** 是否显示左侧块手柄和加号 */
  showBlockHandles?: boolean
  /** 是否继承外层编辑器布局容器 */
  inheritLayout?: boolean
  /** 编辑器失焦回调 */
  /** 键盘事件回调 */
  onKeyDown?: (event: KeyboardEvent) => boolean
  /** 编辑器失焦回调 */
  onBlur?: (html: string, json: any) => void
}

// Mention 建议配置 (使用分类菜单)
const mentionSuggestion = {
  items: ({ query }: { query: string }) => {
    // Return a sentinel item to trigger render.
    // Data fetching is handled by the component.
    return ['trigger']
  },

  render: () => {
    let component: ReactRenderer<MentionMenuAdapterRef> | null = null
    let popup: TippyInstance[] | null = null

    return {
      onStart: (props: any) => {
        component = new ReactRenderer(MentionMenuAdapter, {
          props,
          editor: props.editor,
        })

        if (!props.clientRect) {
          return
        }

        popup = tippy('body', {
          getReferenceClientRect: props.clientRect,
          appendTo: () => document.body,
          content: component.element,
          showOnCreate: true,
          interactive: true,
          trigger: 'manual',
          placement: 'bottom-start',
        })
      },

      onUpdate(props: any) {
        component?.updateProps(props)

        if (!props.clientRect) {
          return
        }

        popup?.[0]?.setProps({
          getReferenceClientRect: props.clientRect,
        })
      },

      onKeyDown(props: any) {
        if (props.event.key === 'Escape') {
          popup?.[0]?.hide()
          return true
        }

        return component?.ref?.onKeyDown(props) ?? false
      },

      onExit() {
        popup?.[0]?.destroy()
        component?.destroy()
      },
    }
  },
}

import { CustomListItem } from './extensions/custom-list-item'
import { ListClickHandler } from './extensions/list-click-handler'
import { ListNumberMenu } from './list-number-menu'
import { BlockHandleMenu } from './block-handle-menu'

// ... existing imports

// Custom Mention extension to support 'type' attribute
const CustomMention = Mention.extend({
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: element => element.getAttribute('data-id'),
        renderHTML: attributes => {
          if (!attributes.id) {
            return {}
          }
          return {
            'data-id': attributes.id,
          }
        },
      },
      label: {
        default: null,
        parseHTML: element => element.getAttribute('data-label'),
        renderHTML: attributes => {
          if (!attributes.label) {
            return {}
          }
          return {
            'data-label': attributes.label,
          }
        },
      },
      type: {
        default: null,
        parseHTML: element => element.getAttribute('data-type'),
        renderHTML: attributes => {
          if (!attributes.type) {
            return {}
          }
          return {
            'data-type': attributes.type,
          }
        },
      },
    }
  },
  renderHTML({ node, HTMLAttributes }) {
    const type = node.attrs.type
    const label = node.attrs.label ?? node.attrs.id

    // 统一渲染逻辑：所有类型都作为实体处理（带图标），人员类型通过 mention-person 类进行颜色区分
    const baseClass = 'mention mention-entity'
    const typeSpecificClass = (type === 'member' || type === 'client') ? 'mention-person' : ''

    return [
      'span',
      {
        class: (HTMLAttributes.class || '') + ` ${baseClass} ${typeSpecificClass}`,
        'data-mention': '',
        'data-id': node.attrs.id,
        'data-label': label,
        'data-type': type
      },
      label // 移除 @ 前缀，统一由图标标识
    ]
  },
})

/**
 * 去除 Markdown 内容开头的一级标题
 * 例如: "# 文档标题\n\n正文内容" -> "正文内容"
 * 这是因为文档标题由系统独立管理，AI 输出的内容不应包含标题
 */
function stripLeadingH1FromMarkdown(content: string): string {
  if (!content) return ''

  // 匹配开头的一级标题（# 标题）
  // 支持 # 后有空格或无空格的情况
  // 匹配到第一个换行符后的内容
  const h1Pattern = /^#\s+[^\n]+\n+/
  const stripped = content.replace(h1Pattern, '')

  return stripped.trim()
}

/**
 * 去除 HTML 内容开头的 h1 标签
 * 例如: "<h1>文档标题</h1><p>正文</p>" -> "<p>正文</p>"
 */
function stripLeadingH1FromHTML(content: string): string {
  if (!content) return ''

  // 匹配开头的 h1 标签（包括可能的属性和空白）
  const h1Pattern = /^\s*<h1[^>]*>[\s\S]*?<\/h1>\s*/i
  const stripped = content.replace(h1Pattern, '')

  return stripped.trim()
}

/**
 * Helper to parse AI content from Markdown to HTML
 * Prevents raw Markdown from being displayed in the editor
 * @param content - The content to parse
 * @param stripLeadingH1 - If true, removes the leading H1 title from content (for overwrite operations)
 */
function parseAIContent(content: string, stripLeadingH1: boolean = false): string {
  if (!content) return ''

  // 如果需要去除开头的标题，先处理 Markdown
  let processedContent = content
  if (stripLeadingH1) {
    processedContent = stripLeadingH1FromMarkdown(content)
  }

  // If it already looks like HTML, return as is (simple check)
  const trimmed = processedContent.trim()
  if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
    // 如果是 HTML 且需要去除标题，处理 HTML 格式
    if (stripLeadingH1) {
      return stripLeadingH1FromHTML(processedContent)
    }
    return processedContent
  }

  // Use marked to parse Markdown
  // async: false is required for synchronous parsing
  let html = marked.parse(processedContent, { async: false }) as string

  // 如果需要去除标题，再次检查生成的 HTML（marked 可能生成 h1）
  if (stripLeadingH1) {
    html = stripLeadingH1FromHTML(html)
  }

  return html
}

export function AiEditor({
  content = '',
  onChange,
  onBlur,
  className,
  editable = true,
  enableAI = true,
  onEditorReady,
  placeholder = "输入 '/' 唤起命令，或 '@' 引用项目/文档...",
  minHeight = '300px',
  maxHeight,
  showToolbar = true,
  variant = 'full',
  showBlockHandles = true,
  inheritLayout = false,
  ...props
}: AiEditorProps) {
  const router = useRouter()
  const [showTableMenu, setShowTableMenu] = useState(false)
  const editorFrameRef = useRef<HTMLDivElement>(null)
  const editorLayoutStyle = useMemo(
    () => getEditorLayoutCssVars(variant, showBlockHandles),
    [showBlockHandles, variant]
  )

  // 根据 variant 决定最小高度（优先使用传入的 minHeight）
  const effectiveMinHeight = minHeight

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // ... (existing configs)
        heading: {
          levels: [1, 2, 3],
        },
        bulletList: {
          keepMarks: true,
          keepAttributes: false,
        },
        orderedList: {
          keepMarks: true,
          keepAttributes: false,
        },
        // 禁用默认 ListItem，使用自定义的
        listItem: false,
        // Disable default blockquote to use custom config with extra input rules
        blockquote: false,
      }),
      // Custom Blockquote with | shortcut
      Blockquote.extend({
        addInputRules() {
          return [
            // Standard markdown >
            wrappingInputRule({
              find: /^> $/,
              type: this.type,
            }),
            // Custom | shortcut
            wrappingInputRule({
              find: /^\| $/,
              type: this.type,
            }),
          ]
        }
      }),
      CustomListItem,
      ListClickHandler,
      Placeholder.configure({
        placeholder: placeholder,
        emptyEditorClass: 'is-editor-empty',
      }),
      Typography,
      SlashCommand.configure({
        enableImageGeneration: false,
      }),
      Highlight.configure({
        multicolor: true,
        HTMLAttributes: {
          class: 'ai-highlight',
        },
      }),
      // 表格扩展
      Table.configure({
        resizable: true,
        HTMLAttributes: {
          class: 'editor-table',
        },
      }),
      TableRow,
      TableHeader,
      TableCell,
      // Mention 扩展 - 文档内 @ 引用
      CustomMention.configure({
        HTMLAttributes: {
          class: 'cursor-pointer', // 基础样式在 globals.css 的 .prose .mention
        },
        suggestion: mentionSuggestion,
        // 使用新 API 替代已弃用的 renderLabel
        renderText({ node }) {
          return `@${node.attrs.label ?? node.attrs.id}`
        },
      }),
      Image.configure({
        allowBase64: true,
        HTMLAttributes: {
          class: 'rounded-lg border border-border mx-auto',
        },
      }),
      DragAndDropImage,
      // Markdown 粘贴支持
      MarkdownPaste,
      ...(showBlockHandles ? [
        BlockHandle.configure({
          dragHandleWidth: 24,
        }),
      ] : []),
    ],
    content: typeof content === 'string' ? content : content,
    editable,
    editorProps: {
      transformPastedHTML: (html) => normalizePastedHtml(html),
      attributes: {
        class: cn(
          // 使用 prose 类实现干净的排版
          'prose prose-base dark:prose-invert',
          // 自定义样式：无边框、无干扰写作模式
          'w-full max-w-none',
          'focus:outline-none',
          'ai-editor-layout-prose'
        ),
        style: [
          `min-height: ${effectiveMinHeight}`,
          maxHeight ? `max-height: ${maxHeight}; overflow-y: auto` : '',
        ].filter(Boolean).join('; '),
      },
      scrollMargin: {
        // 确保光标距离视口边缘有足够的空间
        // 底部设置为视口高度的 10%，保持光标在屏幕中上部
        bottom: Math.max(100, Math.floor(window?.innerHeight * 0.1) || 100),
        top: 100,
        left: 0,
        right: 0,
      },
      scrollThreshold: {
        // 当光标接近边缘时触发滚动
        bottom: 200,
        top: 100,
        left: 0,
        right: 0,
      },
      handleClick: (view, pos, event) => {
        const target = event.target as HTMLElement
        if (target.closest('.mention')) {
          const mention = target.closest('.mention') as HTMLElement
          const id = mention.getAttribute('data-id')
          const type = mention.getAttribute('data-type')

          if (id && type) {
            event.preventDefault()

            // 处理任务类型 - 打开任务详情页
            if (type === 'task') {
              router.push(buildTaskDetailUrl({ taskId: id }))

              return true
            }

            // 处理文档和项目类型 - 在当前工作台内切换视图
            if (type === 'document' || type === 'project' || type === 'doc') {
              const viewType = type === 'document' ? 'doc' : type
              router.push(`/dashboard?view=${viewType}&id=${id}`)
              return true
            }
          }
        }
        return false
      },
      handleKeyDown: (view, event) => {
        if (props.onKeyDown) {
          // 如果外部 handler 返回 true，则阻止默认行为（ProseMirror 的 handleKeyDown 返回 true 表示已处理）
          return props.onKeyDown(event as unknown as KeyboardEvent)
        }
        return false
      }
    },
    onUpdate: ({ editor }) => {
      onChange?.(editor.getHTML(), editor.getJSON())
    },
    onBlur: ({ editor }) => {
      onBlur?.(editor.getHTML(), editor.getJSON())
    },
    // 避免 SSR 问题
    immediatelyRender: false,
  })

  // AI 命令处理
  const handleAICommand = useCallback((command: string, selectedText: string) => {
    // 不再直接处理，而是触发 AI 助手事件
    emitTriggerAiAgent({
      command,
      text: selectedText,
      mode: 'execute' // 直接发送请求
    })
  }, [])

  // 通知父组件 editor 已准备好
  useEffect(() => {
    if (editor) {
      onEditorReady?.(editor)
    }
  }, [editor, onEditorReady])

  // 同步 editable 属性变化
  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.setEditable(editable)
    }
  }, [editor, editable])

  // 在编辑器创建后立即确保可编辑状态正确
  useEffect(() => {
    if (editor && !editor.isDestroyed && editable && !editor.isEditable) {
      editor.setEditable(true)
    }
  }, [editor, editable])

  // 同步外部 content prop 变化到编辑器
  // 处理两种场景：
  // 1. 清空编辑器（如聊天输入框发送后清空）
  // 2. 填充内容（如蓝图页面异步获取项目描述后更新）
  useEffect(() => {
    if (!editor || editor.isDestroyed) return

    // 只有当 content 是字符串类型时才处理
    // JSON 对象类型的 content 不应触发此逻辑
    if (typeof content !== 'string') return

    const currentContent = editor.getHTML().trim()
    const currentHasContent = Boolean(
      currentContent.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim() ||
      /<(img|table|ul|ol|blockquote|pre|hr)\b/i.test(currentContent)
    )
    const newContent = content.trim()
    const newHasContent = Boolean(
      newContent.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim() ||
      /<(img|table|ul|ol|blockquote|pre|hr)\b/i.test(newContent)
    )

    // 场景1：当外部传入空内容且编辑器有内容时，清空编辑器
    if (!newHasContent && currentHasContent) {
      editor.commands.clearContent()
      return
    }

    if (!newHasContent || currentContent === newContent) {
      return
    }

    // 用户正在编辑已有内容时，不用外部 props 覆盖本地状态。
    if (editor.isFocused && currentHasContent) {
      return
    }

    // 场景2：异步填充内容，或失焦后父组件传入了规范化后的 HTML
    if (newHasContent) {
      editor.commands.setContent(newContent)
    }
  }, [editor, content])

  // 高亮动画状态
  const [highlightState, setHighlightState] = useState<{
    active: boolean
    phase: 'entering' | 'active' | 'exiting' | 'idle'
    source?: string
  }>({ active: false, phase: 'idle' })

  // 显示 AI 更新提示
  // 显示 AI 更新提示
  const [showUpdateBadge, setShowUpdateBadge] = useState(false)

  // 任务创建器状态
  const [taskCreatorOpen, setTaskCreatorOpen] = useState(false)
  const [taskCreatorPos, setTaskCreatorPos] = useState({ x: 0, y: 0 })

  // 任务编辑状态
  const [editTaskOpen, setEditTaskOpen] = useState(false)
  const [editingTaskData, setEditingTaskData] = useState<TaskWithSubtasks | null>(null)
  const currentContext = useUIStore(state => state.currentContext)

  // 监听任务创建器触发
  useEffect(() => {
    return onTriggerTaskCreator(({ x, y }) => {
      setTaskCreatorPos({ x, y })
      setTaskCreatorOpen(true)
    })
  }, [])

  // 处理任务编辑（由 EditorContextMenu 调用）
  const handleEditTask = async (taskId: string) => {
    try {
      const task = await getTask(taskId)
      if (task) {
        setEditingTaskData(task as TaskWithSubtasks)
        setEditTaskOpen(true)
      }
    } catch (error) {
      console.error('Failed to load task:', error)
    }
  }

  const handleTaskCreated = (task: any) => {
    if (editor) {
      // 插入任务引用
      editor.chain().focus().insertContent([
        {
          type: 'mention',
          attrs: {
            id: task.id,
            label: task.title,
            type: 'task'
          }
        },
        {
          type: 'text',
          text: ' '
        }
      ]).run()
    }
  }

  // ============================================
  // 注册编辑器状态获取器（供 AI Panel 调用）
  // ============================================

  // 辅助函数：从 JSON 结构中提取文档大纲（标题）
  const extractOutline = useCallback((json: any): Array<{ level: number; text: string; position: number }> => {
    const outline: Array<{ level: number; text: string; position: number }> = []
    let position = 0

    function traverse(nodes: any[]) {
      for (const node of nodes || []) {
        if (node.type === 'heading') {
          outline.push({
            level: node.attrs?.level || 1,
            text: node.content?.map((c: any) => c.text || '').join('') || '',
            position
          })
        }
        position++
        if (node.content) traverse(node.content)
      }
    }

    traverse(json?.content || [])
    return outline
  }, [])

  useEffect(() => {
    if (!editor) return

    const getState = (): EditorState => {
      const { from, to } = editor.state.selection
      const selectedText = editor.state.doc.textBetween(from, to, ' ')
      const plainText = editor.state.doc.textContent
      const fullContent = editor.getHTML()
      const jsonContent = editor.getJSON()

      return {
        fullContent,
        plainText,
        selectedText,
        cursorPosition: from,
        isEmpty: editor.isEmpty,
        charCount: plainText.length,
        jsonContent,
        outline: extractOutline(jsonContent),
      }
    }

    registerEditorStateGetter(getState)

    return () => {
      registerEditorStateGetter(() => null)
    }
  }, [editor, extractOutline])


  // ============================================
  // 验证 Mentions 是否仍然存在（标记已删除的）
  // ============================================
  useEffect(() => {
    if (!editor || editor.isDestroyed) return

    const validateMentionsInEditor = async () => {
      // 延迟执行，确保 DOM 已经渲染
      await new Promise(resolve => setTimeout(resolve, 100))

      if (!editor || editor.isDestroyed) return

      // 获取所有 mention 元素
      // 注意：必须再次检查 editor 状态，因为 setTimeout 期间编辑器可能已被销毁
      const editorElement = editor.view.dom
      const mentionElements = editorElement.querySelectorAll('.mention[data-id][data-type]')

      if (mentionElements.length === 0) return

      // 收集所有需要验证的 mentions
      const mentionsToValidate: { id: string; type: string }[] = []
      mentionElements.forEach(el => {
        const id = el.getAttribute('data-id')
        const type = el.getAttribute('data-type')
        if (id && type) {
          mentionsToValidate.push({ id, type })
        }
      })

      if (mentionsToValidate.length === 0) return

      try {
        // 动态导入验证函数
        const { validateMentions } = await import('@/app/actions/mentions')

        if (!editor || editor.isDestroyed) return

        const validationResult = await validateMentions(mentionsToValidate)

        if (!editor || editor.isDestroyed) return

        // 标记已删除的 mentions
        mentionElements.forEach(el => {
          const id = el.getAttribute('data-id')
          if (id && validationResult[id] === false) {
            el.classList.add('mention-deleted')
          } else {
            el.classList.remove('mention-deleted')
          }
        })
      } catch (error) {
        console.error('[AI Editor] Failed to validate mentions:', error)
      }
    }

    validateMentionsInEditor()
  }, [editor, content])

  // ============================================
  // 精准高亮辅助函数 - 使用 Tiptap Chain API
  // ============================================
  const applyFlashHighlight = useCallback((
    startPos: number,
    endPos: number,
    duration: number = 2000
  ) => {
    if (!editor || editor.isDestroyed) return

    // 确保位置有效
    const docSize = editor.state.doc.content.size
    const safeFrom = Math.max(1, Math.min(startPos, docSize))
    const safeTo = Math.max(safeFrom, Math.min(endPos, docSize))

    if (safeFrom >= safeTo) {
      console.log('[AI Editor] ❌ Invalid range:', { safeFrom, safeTo })
      return
    }

    console.log('[AI Editor] 🎨 Applying highlight via chain API:', { safeFrom, safeTo, duration })

    try {
      // 使用 Tiptap Chain API - 更可靠
      // 1. 设置选区到目标范围
      // 2. 应用高亮
      // 3. 取消选区（移动光标到末尾）
      editor
        .chain()
        .focus()
        .setTextSelection({ from: safeFrom, to: safeTo })
        .setHighlight({ color: '#fef08a' })
        .setTextSelection(safeTo)
        .run()

      console.log('[AI Editor] ✅ Highlight applied via chain API')

      // 检查 DOM 是否真的有 mark 元素
      setTimeout(() => {
        const marks = document.querySelectorAll('.ProseMirror mark, .prose mark')
        console.log('[AI Editor] 🔍 DOM mark elements found:', marks.length)
      }, 100)

    } catch (err) {
      console.error('[AI Editor] ❌ Failed to apply highlight:', err)
    }

    // 显示更新标记
    setShowUpdateBadge(true)

    // 定时移除高亮
    setTimeout(() => {
      if (!editor.isDestroyed) {
        try {
          // 使用 chain API 移除高亮
          editor
            .chain()
            .focus()
            .setTextSelection({ from: safeFrom, to: safeTo })
            .unsetHighlight()
            .setTextSelection(safeTo)
            .run()

          console.log('[AI Editor] 🗑️ Highlight removed')
        } catch (err) {
          // 如果精准清除失败，回退到清除全文档高亮
          console.log('[AI Editor] ⚠️ Fallback: clearing all highlights')
          editor.chain().selectAll().unsetHighlight().run()
        }
        setShowUpdateBadge(false)
      }
    }, duration)
  }, [editor])

  // ============================================
  // 监听全能文档操作事件 (manipulateDocument)
  // ============================================
  useEffect(() => {
    if (!editor) return

    const unsubscribe = onManipulateDocument((payload: ManipulateDocumentEvent) => {
      const { action, content, scope = 'first', targetText, requestId } = payload

      // 发送结果的辅助函数
      const sendResult = (success: boolean, error?: string) => {
        if (requestId) {
          emitManipulateDocumentResult({ success, requestId, error, action })
        }
      }

      try {
        switch (action) {
          case 'overwrite':
            // 清空并写入新内容（用于全文优化/重写）
            // stripLeadingH1=true: 自动去除 AI 返回内容开头的一级标题
            // 因为文档标题由系统独立管理，不应在正文中重复显示
            editor.commands.setContent(parseAIContent(content, true))
            editor.commands.focus('end')
            // 全量替换：只显示 badge，不高亮全文
            setShowUpdateBadge(true)
            setTimeout(() => setShowUpdateBadge(false), 1500)
            sendResult(true)
            break

          case 'insert': {
            // 在当前光标位置插入（用于续写）
            const insertPos = editor.state.selection.from
            editor.chain().focus().insertContent(parseAIContent(content)).run()

            // 计算插入后的结束位置
            const newEndPos = editor.state.selection.from

            // 高亮新插入的内容
            if (newEndPos > insertPos) {
              applyFlashHighlight(insertPos, newEndPos, 2000)
            }

            // 滚动到插入内容底部
            setTimeout(() => {
              const editorElement = document.querySelector('.ProseMirror')
              if (editorElement) {
                editorElement.scrollTop = editorElement.scrollHeight
              }
            }, 100)
            sendResult(true)
            break
          }

          case 'replace': {
            // 精准替换逻辑（根据 scope 采用不同策略）
            const { from, to } = editor.state.selection
            const hasSelection = from !== to
            const fullText = editor.getText()

            // ============================================
            // 处理 scope: 'selection' - 优先使用选区
            // ============================================
            if (scope === 'selection') {
              if (hasSelection) {
                // 有选区，直接替换选区内容
                const replaceStart = from
                editor.chain().focus().deleteSelection().insertContent(parseAIContent(content)).run()
                const replaceEnd = editor.state.selection.from

                if (replaceEnd > replaceStart) {
                  applyFlashHighlight(replaceStart, replaceEnd, 2000)
                }
              } else {
                // 选区为空，自动降级为 first 模式
                if (targetText) {
                  const matchResult = findBestMatchInDoc(editor.state.doc, targetText)
                  if (matchResult.matchType !== 'none') {
                    const docFrom = matchResult.from
                    const docTo = matchResult.to
                    editor
                      .chain()
                      .focus()
                      .setTextSelection({ from: docFrom, to: docTo })
                      .deleteSelection()
                      .insertContent(parseAIContent(content))
                      .run()
                    const newEndPos = editor.state.selection.from
                    if (newEndPos > docFrom) {
                      applyFlashHighlight(docFrom, newEndPos, 2000)
                    }
                  } else {
                    // 降级为插入
                    const insertStart = editor.state.selection.from
                    editor.chain().focus().insertContent(parseAIContent(content)).run()
                    const insertEnd = editor.state.selection.from
                    if (insertEnd > insertStart) {
                      applyFlashHighlight(insertStart, insertEnd, 2000)
                    }
                  }
                } else {
                  // 无目标文本，直接插入
                  const insertStart = editor.state.selection.from
                  editor.chain().focus().insertContent(parseAIContent(content)).run()
                  const insertEnd = editor.state.selection.from
                  if (insertEnd > insertStart) {
                    applyFlashHighlight(insertStart, insertEnd, 2000)
                  }
                }
              }
              break
            }

            // ============================================
            // 处理 scope: 'all' - 批量替换所有匹配项
            // ============================================
            if (scope === 'all' && targetText) {
              // 使用 ProseMirror 原生 API 查找所有匹配位置（确保位置准确）
              const allMatches = findAllMatchesInDoc(editor.state.doc, targetText)
              const matchCount = allMatches.length

              if (matchCount === 0) {
                setShowUpdateBadge(true)
                setTimeout(() => setShowUpdateBadge(false), 1500)
                break
              }

              // 方案：循环查找并替换，每次替换后重新查找
              // 这样可以确保位置始终准确
              let replacedCount = 0
              const maxIterations = matchCount + 10 // 防止无限循环

              for (let i = 0; i < maxIterations; i++) {
                // 每次重新查找第一个匹配
                const currentMatches = findAllMatchesInDoc(editor.state.doc, targetText)
                if (currentMatches.length === 0) break

                const match = currentMatches[0] // 取第一个

                // 执行单次替换并提交
                editor.chain()
                  .setTextSelection({ from: match.from, to: match.to })
                  .deleteSelection()
                  .insertContent(parseAIContent(content))
                  .run()
                replacedCount++
              }

              // 显示 badge 提示替换完成
              setShowUpdateBadge(true)
              setTimeout(() => setShowUpdateBadge(false), 2000)

              break
            }

            // ============================================
            // 处理 scope: 'first' - 替换第一个匹配项（默认）
            // ============================================
            if (hasSelection) {
              // 有选区时优先使用选区
              const replaceStart = from
              editor.chain().focus().deleteSelection().insertContent(parseAIContent(content)).run()
              const replaceEnd = editor.state.selection.from

              if (replaceEnd > replaceStart) {
                applyFlashHighlight(replaceStart, replaceEnd, 2000)
              }
            } else if (targetText) {
              // 没有选区，使用精准定位替换
              const matchResult = findBestMatchInDoc(editor.state.doc, targetText)

              if (matchResult.matchType !== 'none') {
                const docFrom = matchResult.from
                const docTo = matchResult.to

                editor
                  .chain()
                  .focus()
                  .setTextSelection({ from: docFrom, to: docTo })
                  .deleteSelection()
                  .insertContent(parseAIContent(content))
                  .run()

                const newEndPos = editor.state.selection.from
                if (newEndPos > docFrom) {
                  applyFlashHighlight(docFrom, newEndPos, 2000)
                }
              } else {
                // 匹配失败，尝试降级处理

                // 降级策略：如果目标文本很长（可能是整段），尝试 HTML 替换
                if (targetText.length > 100) {
                  const plainTargetNormalized = normalizeText(targetText)
                  let foundInHTML = false

                  editor.state.doc.descendants((node) => {
                    if (node.isText && !foundInHTML) {
                      const nodeText = node.text || ''
                      if (normalizeText(nodeText).includes(plainTargetNormalized.substring(0, 30))) {
                        foundInHTML = true
                      }
                    }
                  })

                  if (!foundInHTML) {
                    const insertStart = editor.state.selection.from
                    editor.chain().focus().insertContent(parseAIContent(content)).run()
                    const insertEnd = editor.state.selection.from
                    if (insertEnd > insertStart) {
                      applyFlashHighlight(insertStart, insertEnd, 2000)
                    }
                  }
                } else {
                  const insertStart = editor.state.selection.from
                  editor.chain().focus().insertContent(parseAIContent(content)).run()
                  const insertEnd = editor.state.selection.from
                  if (insertEnd > insertStart) {
                    applyFlashHighlight(insertStart, insertEnd, 2000)
                  }
                }
              }
            } else {
              // 既没有选区也没有目标文本，作为插入处理
              const insertStart = editor.state.selection.from
              editor.chain().focus().insertContent(parseAIContent(content)).run()
              const insertEnd = editor.state.selection.from
              if (insertEnd > insertStart) {
                applyFlashHighlight(insertStart, insertEnd, 2000)
              }
            }
            sendResult(true)
            break
          }
        }
      } catch (error) {
        console.error('[AI Editor] manipulateDocument error:', error)
        sendResult(false, error instanceof Error ? error.message : '操作执行失败')
      }
    })

    return unsubscribe
  }, [editor, applyFlashHighlight])

  // 监听 AI 续写事件
  useEffect(() => {
    const handleAIContinue = async (event: CustomEvent<{ editor: any }>) => {
      if (!editor) return

      // 获取光标前 500 个字符作为上下文
      const { from } = editor.state.selection
      const textBefore = editor.state.doc.textBetween(
        Math.max(0, from - 500),
        from,
        ' '
      )

      if (!textBefore.trim()) {
        return
      }

      // 插入 loading 标记
      editor.chain().focus().insertContent(' ✨ AI 正在思考...').run()
      const loadingEnd = editor.state.selection.from

      try {
        const result = await aiContinueWriting(textBefore)
        if (result.success && result.result) {
          // 删除 loading 标记并插入结果
          editor
            .chain()
            .focus()
            .deleteRange({ from: loadingEnd - 14, to: loadingEnd })
            .insertContent(parseAIContent(result.result))
            .run()
        } else {
          // 删除 loading 标记
          editor
            .chain()
            .focus()
            .deleteRange({ from: loadingEnd - 14, to: loadingEnd })
            .run()
          console.error('AI continue failed:', result.error)
        }
      } catch (error) {
        console.error('AI continue error:', error)
        // 删除 loading 标记
        editor
          .chain()
          .focus()
          .deleteRange({ from: loadingEnd - 14, to: loadingEnd })
          .run()
      }
    }

    window.addEventListener('ai-continue', handleAIContinue as unknown as EventListener)
    return () => {
      window.removeEventListener('ai-continue', handleAIContinue as unknown as EventListener)
    }
  }, [editor])

  // 监听 AI Panel 的文档更新事件
  useEffect(() => {
    if (!editor) return

    const unsubscribe = onEditorChange((payload: EditorChangeEvent) => {
      const { operation, content } = payload

      // 记录插入前的位置（用于高亮新内容）
      const beforePos = editor.state.selection.from

      switch (operation) {
        case 'replace':
          // 替换全部内容
          editor.commands.setContent(parseAIContent(content))
          break
        case 'append':
          // 追加到末尾
          editor.chain().focus('end').insertContent(parseAIContent(content)).run()
          break
        case 'insert':
          // 在光标处插入
          editor.chain().focus().insertContent(parseAIContent(content)).run()
          break
      }

      // 触发高亮动画 - 更流畅的渐变效果
      const duration = payload.highlightDuration || 2000

      // 进入阶段
      setHighlightState({ active: true, phase: 'entering', source: payload.source })
      setShowUpdateBadge(true)

      // 激活阶段
      setTimeout(() => {
        setHighlightState({ active: true, phase: 'active', source: payload.source })
      }, 200)

      // 退出阶段
      setTimeout(() => {
        setHighlightState({ active: true, phase: 'exiting', source: payload.source })
      }, duration - 300)

      // 完全关闭
      setTimeout(() => {
        setHighlightState({ active: false, phase: 'idle' })
        setShowUpdateBadge(false)
      }, duration)
    })

    return unsubscribe
  }, [editor])

  // 监听 AI 精准文档编辑事件 (Phase 4)
  useEffect(() => {
    if (!editor) return

    const handlePatchDocument = (event: CustomEvent<{
      strategy: 'insert_after_heading' | 'search_and_replace' | 'replace' | 'append_to_section' | 'prepend_to_section'
      target: string
      content: string
      matchCase?: boolean
    }>) => {
      const { strategy, target, content, matchCase = false } = event.detail
      const currentContent = editor.getHTML()
      const contentHtml = parseAIContent(content)

      switch (strategy) {
        case 'insert_after_heading': {
          // 在指定标题后插入内容
          // 提取目标中的关键词（去掉编号和标点）
          const keywords = target.replace(/^\d+\.\s*/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

          // 更宽松的匹配：只匹配标题中包含关键词的部分
          const headingRegex = new RegExp(
            `(<h[1-6][^>]*>[^<]*${keywords}[^<]*</h[1-6]>)`,
            matchCase ? '' : 'i'
          )

          let match = currentContent.match(headingRegex)

          // 如果没匹配到，尝试匹配包含 HTML 标签的标题
          if (!match) {
            const looseRegex = new RegExp(
              `(<h[1-6][^>]*>.*?${keywords}.*?</h[1-6]>)`,
              matchCase ? 's' : 'si'
            )
            match = currentContent.match(looseRegex)
          }

          if (match) {
            const newContent = currentContent.replace(
              match[0],
              `${match[0]}${contentHtml}`
            )
            editor.commands.setContent(newContent)
          } else {
            // 未找到标题，追加到末尾
            editor.chain().focus('end').insertContent(contentHtml).run()
          }
          break
        }

        case 'search_and_replace':
        case 'replace': {
          // 搜索并替换（replace 是 search_and_replace 的别名）
          // target 是要搜索的文本，content 是替换后的内容
          const escapedTarget = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          const searchRegex = new RegExp(escapedTarget, matchCase ? 'g' : 'gi')

          const newContent = currentContent.replace(searchRegex, contentHtml)

          if (newContent !== currentContent) {
            editor.commands.setContent(newContent)
          } else {
            // 如果没找到匹配，尝试在目标章节后追加
            editor.chain().focus('end').insertContent(contentHtml).run()
          }
          break
        }

        case 'append_to_section': {
          // 追加到指定章节末尾
          // 支持 HTML 标题标签 (<h1>-<h6>) 和普通段落 (<p>)
          const escapedTarget = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

          // 先尝试匹配标题标签
          let sectionRegex = new RegExp(
            `(<h[1-6][^>]*>.*?${escapedTarget}.*?</h[1-6]>)([\\s\\S]*?)(?=<h[1-6]|$)`,
            matchCase ? '' : 'i'
          )
          let match = currentContent.match(sectionRegex)

          // 如果没找到标题，尝试匹配段落
          if (!match) {
            sectionRegex = new RegExp(
              `(<p[^>]*>.*?${escapedTarget}.*?</p>)([\\s\\S]*?)(?=<h[1-6]|<p|$)`,
              matchCase ? '' : 'i'
            )
            match = currentContent.match(sectionRegex)
          }

          if (match) {
            const newContent = currentContent.replace(
              match[0],
              `${match[1]}${match[2]}\n${contentHtml}`
            )
            editor.commands.setContent(newContent)
          } else {
            // 没找到目标，直接追加到末尾
            editor.chain().focus('end').insertContent(`\n${contentHtml}`).run()
          }
          break
        }

        case 'prepend_to_section': {
          // 在章节标题后立即插入
          const escapedTarget = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

          // 先尝试匹配标题标签
          let headingRegex = new RegExp(
            `(<h[1-6][^>]*>.*?${escapedTarget}.*?</h[1-6]>)`,
            matchCase ? '' : 'i'
          )
          let match = currentContent.match(headingRegex)

          // 如果没找到标题，尝试匹配段落
          if (!match) {
            headingRegex = new RegExp(
              `(<p[^>]*>.*?${escapedTarget}.*?</p>)`,
              matchCase ? '' : 'i'
            )
            match = currentContent.match(headingRegex)
          }

          if (match) {
            const newContent = currentContent.replace(
              match[0],
              `${match[0]}\n${contentHtml}\n`
            )
            editor.commands.setContent(newContent)
          } else {
            // 没找到目标，直接追加
            editor.chain().focus('end').insertContent(`\n${contentHtml}`).run()
          }
          break
        }
      }

      // 触发高亮动画
      setHighlightState({ active: true, phase: 'entering', source: 'ai-patch' })
      setShowUpdateBadge(true)
      setTimeout(() => setHighlightState({ active: true, phase: 'active', source: 'ai-patch' }), 200)
      setTimeout(() => setHighlightState({ active: true, phase: 'exiting', source: 'ai-patch' }), 1700)
      setTimeout(() => {
        setHighlightState({ active: false, phase: 'idle' })
        setShowUpdateBadge(false)
      }, 2000)
    }

    window.addEventListener('ai-patch-document', handlePatchDocument as unknown as EventListener)
    return () => {
      window.removeEventListener('ai-patch-document', handlePatchDocument as unknown as EventListener)
    }
  }, [editor])

  // 🆕 处理 applyPatch 事件（模糊匹配精准补丁）
  useEffect(() => {
    if (!editor) return

    const handleApplyPatch = (event: CustomEvent<{
      documentId: string
      targetContext: string
      replacement: string
      matchThreshold: number
    }>) => {
      const { targetContext, replacement, matchThreshold = 0.6 } = event.detail

      const doc = editor.state.doc

      // 使用 findBestMatchInDoc 进行匹配
      const match = findBestMatchInDoc(doc, targetContext)

      if (match.matchType !== 'none' && match.from !== match.to) {
        // 找到匹配，执行替换
        // 使用 Tiptap 的 insertContentAt 进行替换
        editor.chain()
          .focus()
          .insertContentAt({ from: match.from, to: match.to }, parseAIContent(replacement))
          .run()

        // 触发高亮动画
        setHighlightState({ active: true, phase: 'entering', source: 'ai-patch' })
        setShowUpdateBadge(true)
        setTimeout(() => setHighlightState({ active: true, phase: 'active', source: 'ai-patch' }), 200)
        setTimeout(() => setHighlightState({ active: true, phase: 'exiting', source: 'ai-patch' }), 1700)
        setTimeout(() => {
          setHighlightState({ active: false, phase: 'idle' })
          setShowUpdateBadge(false)
        }, 2000)
      } else {
        // 没找到匹配，尝试使用 Fuse.js 模糊搜索

        // 提取文档中所有文本节点
        const textNodes: Array<{ text: string; from: number; to: number }> = []
        doc.descendants((node: any, pos: number) => {
          if (node.isText && node.text) {
            textNodes.push({
              text: node.text,
              from: pos,
              to: pos + node.text.length
            })
          }
        })

        // 使用 Fuse.js 进行模糊搜索
        const fuse = new Fuse(textNodes, {
          keys: ['text'],
          threshold: 1 - matchThreshold, // Fuse.js threshold 是反向的
          includeScore: true,
          minMatchCharLength: Math.min(10, targetContext.length),
        })

        const fuzzyResults = fuse.search(targetContext)

        if (fuzzyResults.length > 0 && fuzzyResults[0].score !== undefined && fuzzyResults[0].score < (1 - matchThreshold)) {
          const bestMatch = fuzzyResults[0].item

          editor.chain()
            .focus()
            .insertContentAt({ from: bestMatch.from, to: bestMatch.to }, parseAIContent(replacement))
            .run()

          // 触发高亮动画
          setHighlightState({ active: true, phase: 'entering', source: 'ai-patch' })
          setShowUpdateBadge(true)
          setTimeout(() => setHighlightState({ active: true, phase: 'active', source: 'ai-patch' }), 200)
          setTimeout(() => setHighlightState({ active: true, phase: 'exiting', source: 'ai-patch' }), 1700)
          setTimeout(() => {
            setHighlightState({ active: false, phase: 'idle' })
            setShowUpdateBadge(false)
          }, 2000)
        } else {
          // 可以触发一个通知告诉用户未找到匹配
          window.dispatchEvent(new CustomEvent('ai-notification', {
            detail: {
              type: 'warning',
              title: '未找到匹配文本',
              message: `无法定位: "${targetContext.slice(0, 30)}..."`,
              duration: DEFAULT_TOAST_DURATION_MS
            }
          }))
        }
      }
    }

    window.addEventListener('ai-apply-patch', handleApplyPatch as unknown as EventListener)
    return () => {
      window.removeEventListener('ai-apply-patch', handleApplyPatch as unknown as EventListener)
    }
  }, [editor])

  // 🆕 滚动联动：监听来自 Artifact (如风险报告) 的滚动请求
  // 当用户悬停在风险卡片上时，滚动到文档中对应的条款位置
  useEffect(() => {
    if (!editor) return

    // 用于追踪当前高亮的装饰
    let currentHighlightTimeout: NodeJS.Timeout | null = null

    const handleScrollToText = (event: CustomEvent<ScrollToTextEvent>) => {
      const { text, highlight } = event.detail
      if (!text) return

      console.log('[AI Editor] 🔍 Scroll to text request:', { text: text.slice(0, 50), highlight })

      // 使用 findBestMatchInDoc 定位文本
      const match = findBestMatchInDoc(editor.state.doc, text)

      console.log('[AI Editor] 🔍 Match result:', { matchType: match.matchType, from: match.from, to: match.to })

      if (match.matchType !== 'none' && match.from !== match.to) {
        // 滚动到匹配位置
        const { view } = editor
        try {
          const dom = view.domAtPos(match.from)
          if (dom.node) {
            const element = dom.node.nodeType === Node.TEXT_NODE
              ? dom.node.parentElement
              : (dom.node as HTMLElement)

            element?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            console.log('[AI Editor] ✅ Scrolled to element')

            // 如果需要高亮
            if (highlight) {
              // 清除之前的高亮
              if (currentHighlightTimeout) {
                clearTimeout(currentHighlightTimeout)
              }

              console.log('[AI Editor] 🎨 Applying flash highlight from', match.from, 'to', match.to)
              // 使用临时的视觉高亮（增加到3秒）
              applyFlashHighlight(match.from, match.to, 3000)
            }
          }
        } catch {
          // Failed to get DOM position
          console.log('[AI Editor] ❌ Failed to get DOM position')
        }
      } else {
        console.log('[AI Editor] ❌ No match found')
      }
    }

    const handleClearHighlight = () => {
      // 清除任何临时高亮
      if (currentHighlightTimeout) {
        clearTimeout(currentHighlightTimeout)
        currentHighlightTimeout = null
      }
    }

    window.addEventListener(SCROLL_EVENTS.SCROLL_TO_TEXT, handleScrollToText as unknown as EventListener)
    window.addEventListener(SCROLL_EVENTS.CLEAR_HIGHLIGHT, handleClearHighlight as EventListener)

    // 也监听旧的事件名（兼容风险报告组件）
    window.addEventListener('editor-scroll-to-text', handleScrollToText as unknown as EventListener)
    window.addEventListener('editor-clear-highlight', handleClearHighlight as EventListener)

    return () => {
      window.removeEventListener(SCROLL_EVENTS.SCROLL_TO_TEXT, handleScrollToText as unknown as EventListener)
      window.removeEventListener(SCROLL_EVENTS.CLEAR_HIGHLIGHT, handleClearHighlight as EventListener)
      window.removeEventListener('editor-scroll-to-text', handleScrollToText as unknown as EventListener)
      window.removeEventListener('editor-clear-highlight', handleClearHighlight as EventListener)
      if (currentHighlightTimeout) {
        clearTimeout(currentHighlightTimeout)
      }
    }
  }, [editor, applyFlashHighlight])

  // 根据高亮阶段生成样式
  const getHighlightClasses = () => {
    if (!highlightState.active) return ''

    switch (highlightState.phase) {
      case 'entering':
        return 'ring-2 ring-amber-400/60 bg-amber-50/40 dark:bg-amber-900/20 shadow-md shadow-amber-400/20'
      case 'active':
        return 'ring-4 ring-amber-400/80 bg-amber-50/60 dark:bg-amber-900/30 shadow-lg shadow-amber-400/30'
      case 'exiting':
        return 'ring-2 ring-amber-400/40 bg-amber-50/20 dark:bg-amber-900/10 shadow-sm shadow-amber-400/10'
      default:
        return ''
    }
  }

  return (
    <div
      ref={editorFrameRef}
      className={cn(
        // 容器样式：无边框、干净的背景
        !inheritLayout && 'ai-editor-layout-root',
        'relative w-full rounded-lg bg-background',
        showTableMenu && 'pb-14',
        // 高亮动画过渡
        'transition-[background-color,box-shadow] duration-300 ease-in-out',
        // 动态高亮样式
        getHighlightClasses(),
        className
      )}
      style={inheritLayout ? undefined : editorLayoutStyle}
    >
      {/* AI 更新提示标记 */}
      {showUpdateBadge && (
        <div className="absolute -top-2 -right-2 z-10 animate-in fade-in zoom-in duration-200">
          <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500 text-white text-xs font-medium shadow-lg">
            <span className="animate-pulse">✨</span>
            <span>AI 已更新</span>
          </div>
        </div>
      )}

      {inheritLayout ? (
        <EditorContent editor={editor} />
      ) : (
        <div
          data-editor-shell
          className="ai-editor-layout-shell relative mx-auto"
        >
          <div
            data-editor-block-handle-layer
            className="pointer-events-none absolute inset-0 z-20 overflow-visible"
          />
          <div aria-hidden="true" />
          <div className="ai-editor-layout-column">
            <EditorContent editor={editor} />
          </div>
          <div aria-hidden="true" />
        </div>
      )}



      {/* 表格操作菜单 - 在表格中时显示 */}
      {editor && <TableMenu editor={editor} onVisibilityChange={setShowTableMenu} />}

      {/* 编辑器为空时的样式 */}
      <style jsx global>{`
        .ProseMirror p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          float: left;
          color: var(--muted-foreground);
          opacity: 0.4;
          pointer-events: none;
          height: 0;
        }

        .ProseMirror.ProseMirror-focused li > p.is-editor-empty:first-child::before {
          content: none;
        }

        ${variant === 'minimal' ? `
        .ProseMirror.ProseMirror-focused p.is-editor-empty:first-child::before,
        .ProseMirror.ProseMirror-focused .is-empty[data-placeholder]::before {
          content: none;
        }
        ` : ''}
        
        /* 编辑器聚焦时的样式 */
        .ProseMirror:focus {
          outline: none;
        }
        
        /* 代码块样式 */
        .ProseMirror pre {
          background: hsl(var(--muted));
          border-radius: 0.5rem;
          padding: 0.75rem 1rem;
        }
        
        .ProseMirror pre code {
          background: none;
          padding: 0;
          font-size: 0.875rem;
        }
        
        /* 引用块样式 */
        .ProseMirror blockquote {
          border-left: 3px solid hsl(var(--border));
          padding-left: 1rem;
          color: hsl(var(--muted-foreground));
        }
        
        /* 链接样式 */
        .ProseMirror a {
          color: hsl(var(--primary));
          text-decoration: underline;
          text-underline-offset: 2px;
        }
        
        .ProseMirror a:hover {
          opacity: 0.8;
        }
        
        /* AI 精准高亮样式 */
        .ProseMirror mark.ai-highlight,
        .ProseMirror mark[data-color="#fef08a"] {
          background-color: #fef08a;
          border-radius: 2px;
          padding: 1px 2px;
          animation: ai-highlight-flash 2s ease-out forwards;
        }
        
        @keyframes ai-highlight-flash {
          0% {
            background-color: #fef08a;
            box-shadow: 0 0 8px rgba(250, 204, 21, 0.6);
          }
          70% {
            background-color: #fef08a;
            box-shadow: 0 0 4px rgba(250, 204, 21, 0.3);
          }
          100% {
            background-color: transparent;
            box-shadow: none;
          }
        }
        
        /* ============================================
           表格样式 - 覆盖 prose 默认样式
           ============================================ */
        .ProseMirror table,
        .ProseMirror table.editor-table {
          border-collapse: separate;
          border-spacing: 0;
          margin: 0;
          width: 100%;
          table-layout: fixed;
        }
        
        .ProseMirror table td,
        .ProseMirror table th,
        .ProseMirror table.editor-table td,
        .ProseMirror table.editor-table th {
          box-sizing: border-box;
          min-width: 1em;
          padding: 0.5rem 0.75rem;
          position: relative;
          vertical-align: top;
          box-shadow: inset -1px 0 0 hsl(var(--border)), inset 0 -1px 0 hsl(var(--border));
        }
        
        /* 表头样式 - 移除 prose 的下划线 */
        .ProseMirror table th,
        .ProseMirror table.editor-table th {
          background-color: hsl(var(--muted));
          font-weight: 600;
          text-align: left;
          text-decoration: none !important;
        }
        
        /* 防止表头内容被当作链接 */
        .ProseMirror table th *,
        .ProseMirror table.editor-table th * {
          text-decoration: none !important;
          color: inherit !important;
        }
        
        .ProseMirror table .selectedCell:after,
        .ProseMirror table.editor-table .selectedCell:after {
          background: hsl(var(--primary) / 0.1);
          content: "";
          left: 0;
          right: 0;
          top: 0;
          bottom: 0;
          pointer-events: none;
          position: absolute;
          z-index: 2;
        }
        
        .ProseMirror table .column-resize-handle,
        .ProseMirror table.editor-table .column-resize-handle {
          background-color: hsl(var(--primary));
          bottom: -2px;
          pointer-events: none;
          position: absolute;
          right: -2px;
          top: 0;
          width: 4px;
        }
        
        /* 表格选中整体时的样式 */
        .ProseMirror .tableWrapper {
          position: relative;
          margin: 1rem 0;
          border: 1px solid hsl(var(--border));
          border-radius: 0.5rem;
          overflow: hidden;
        }

        .ProseMirror table tr > *:last-child,
        .ProseMirror table.editor-table tr > *:last-child {
          box-shadow: inset 0 -1px 0 hsl(var(--border));
        }

        .ProseMirror table tr:last-child > *,
        .ProseMirror table.editor-table tr:last-child > * {
          box-shadow: inset -1px 0 0 hsl(var(--border));
        }

        .ProseMirror table tr:last-child > *:last-child,
        .ProseMirror table.editor-table tr:last-child > *:last-child {
          box-shadow: none;
        }
        
        .ProseMirror .tableWrapper.ProseMirror-selectednode {
          outline: 2px solid hsl(var(--primary));
          outline-offset: 2px;
          border-radius: 0.5rem;
        }
        
        /* ============================================
           Mention @ 引用样式
           ============================================ */
        .ProseMirror .mention,
        .ProseMirror span[data-type="mention"],
        .ProseMirror [data-mention] {
          background-color: hsl(var(--primary) / 0.15);
          color: hsl(var(--primary));
          border-radius: 0.25rem;
          padding: 0.125rem 0.5rem;
          font-weight: 500;
          cursor: pointer;
          transition: background-color 0.15s ease;
          display: inline;
          white-space: nowrap;
        }
        
        .ProseMirror .mention:hover,
        .ProseMirror span[data-type="mention"]:hover,
        .ProseMirror [data-mention]:hover {
          background-color: hsl(var(--primary) / 0.25);
        }
        
        /* Mention 下拉菜单样式 */
        .tippy-box {
          background-color: hsl(var(--popover));
          border: 1px solid hsl(var(--border));
          border-radius: 0.5rem;
          box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1);
          min-width: 200px;
          max-width: 320px;
        }

        .tippy-box[data-theme~='slash-command'] {
          background: transparent;
          border: 0;
          border-radius: 0;
          box-shadow: none;
          min-width: 0;
          max-width: none;
        }
        
        .tippy-content {
          padding: 0;
        }
        
        .tippy-arrow {
          display: none;
        }
        
        /* ============================================
           Block Handle - Notion 风格块操作
           ============================================ */
        
        .block-handle-container {
          display: flex;
          align-items: center;
          gap: 2px;
          user-select: none;
          pointer-events: auto;
        }
        
        .block-handle-add,
        .block-handle-drag {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 22px;
          height: 22px;
          border-radius: 4px;
          border: none;
          background: transparent;
          color: hsl(var(--muted-foreground) / 0.6);
          cursor: pointer;
          transition: all 0.15s ease;
          padding: 0;
        }
        
        .block-handle-add:hover,
        .block-handle-drag:hover {
          background: hsl(var(--accent));
          color: hsl(var(--foreground));
        }
        
        .block-handle-drag {
          cursor: grab;
        }
        
        .block-handle-drag:active {
          cursor: grabbing;
        }
      `}</style>

      {/* 右键菜单 */}
      <EditorContextMenu
        editor={editor}
        onAICommand={(cmd, text) => handleAICommand(cmd as AICommand, text)}
        onEditTask={handleEditTask}
      />


      {/* 列表编号菜单 */}
      {editor && <ListNumberMenu editor={editor} />}
      {/* 块操作菜单 */}
      {editor && showBlockHandles && <BlockHandleMenu editor={editor} enableImageGeneration={false} />}
      <TaskCreationPopover
        open={taskCreatorOpen}
        onOpenChange={setTaskCreatorOpen}
        position={taskCreatorPos}
        selectedDate={new Date()}
        onTaskCreate={handleTaskCreated}
        // 由于不在 Dashboard，这里可能无法获取项目列表，或者只能获取部分
        // 简单起见，暂不传 projects，或者后续通过 useProjects 获取
        projects={[]}
      />

      {/* 任务编辑对话框 */}
      <TaskDetailDialog
        task={editingTaskData}
        open={editTaskOpen}
        onOpenChange={setEditTaskOpen}
        onUpdate={() => {
          // 刷新后关闭
          setEditTaskOpen(false)
          setEditingTaskData(null)
        }}
        workspaceId={currentContext?.workspaceId || ''}
      />
    </div>
  )
}
