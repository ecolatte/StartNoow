/**
 * 稳健的流式思考过程解析器
 * 使用四状态状态机，逐字符扫描，防止标签泄露
 * 
 * 支持两种标签格式：
 * - <thought>...</thought> (自定义标准)
 * - <think>...</think> (DeepSeek R1 标准)
 */

// 四状态状态机
export type ParserState = 'text' | 'opening_tag' | 'thinking' | 'closing_tag'

// 解析结果
export interface ParsedContent {
    thought: string        // 思考内容（不含标签）
    content: string        // 干净的回复内容（不含任何标签）
    isThinking: boolean    // 是否正在思考中
}

// 标签常量 - 支持两种格式
const OPEN_TAGS = ['<thought>', '<think>'] as const
const CLOSE_TAGS = ['</thought>', '</think>'] as const

// 用于匹配的辅助函数
function matchesAnyTag(buffer: string, tags: readonly string[]): string | null {
    for (const tag of tags) {
        if (tag.startsWith(buffer)) {
            if (buffer === tag) return tag // 完全匹配
            return '' // 前缀匹配，继续等待
        }
    }
    return null // 不匹配任何标签
}

function isCompleteTag(buffer: string, tags: readonly string[]): boolean {
    return tags.some(tag => buffer === tag)
}

/**
 * 稳健的流式解析器
 * 
 * 状态转换:
 * - text: 正常文本，遇到 '<' 可能转 opening_tag
 * - opening_tag: 正在匹配 <thought>，完整匹配后转 thinking
 * - thinking: 思考内容，遇到 '<' 可能转 closing_tag
 * - closing_tag: 正在匹配 </thought>，完整匹配后转 text
 * 
 * 关键：只有当标签完全闭合后，才确认内容归属
 */
export class ThinkingStreamParser {
    private state: ParserState = 'text'
    private thoughtBuffer: string = ''   // 已确认的思考内容
    private contentBuffer: string = ''   // 已确认的正常内容
    private pendingBuffer: string = ''   // 待确认的字符（可能是标签的一部分）

    /**
     * 处理新的文本块
     */
    process(chunk: string): ParsedContent {
        for (const char of chunk) {
            this.processChar(char)
        }
        return this.getResult()
    }

    /**
     * 处理单个字符
     */
    private processChar(char: string): void {
        switch (this.state) {
            case 'text':
                this.handleTextState(char)
                break
            case 'opening_tag':
                this.handleOpeningTagState(char)
                break
            case 'thinking':
                this.handleThinkingState(char)
                break
            case 'closing_tag':
                this.handleClosingTagState(char)
                break
        }
    }

    private handleTextState(char: string): void {
        if (char === '<') {
            // 可能是开始标签的开头
            this.pendingBuffer = '<'
            this.state = 'opening_tag'
        } else {
            // 普通文本字符
            this.contentBuffer += char
        }
    }

    private handleOpeningTagState(char: string): void {
        this.pendingBuffer += char

        const matchResult = matchesAnyTag(this.pendingBuffer, OPEN_TAGS)

        if (matchResult !== null) {
            if (matchResult !== '') {
                // 完整匹配某个开始标签 (<thought> 或 <think>)
                this.state = 'thinking'
                this.pendingBuffer = ''
            }
            // matchResult === '' 表示前缀匹配，继续等待更多字符
        } else {
            // 不匹配任何标签，把 pending 内容处理为普通文本
            if (char === '<') {
                // 将 pending 中除了最后 '<' 之外的内容作为普通文本
                this.contentBuffer += this.pendingBuffer.slice(0, -1)
                this.pendingBuffer = '<'
                // 保持在 opening_tag 状态
            } else {
                // 普通字符，全部作为文本
                this.contentBuffer += this.pendingBuffer
                this.pendingBuffer = ''
                this.state = 'text'
            }
        }
    }

    private handleThinkingState(char: string): void {
        if (char === '<') {
            // 可能是结束标签的开头
            this.pendingBuffer = '<'
            this.state = 'closing_tag'
        } else {
            // 思考内容
            this.thoughtBuffer += char
        }
    }

    private handleClosingTagState(char: string): void {
        this.pendingBuffer += char

        const matchResult = matchesAnyTag(this.pendingBuffer, CLOSE_TAGS)

        if (matchResult !== null) {
            if (matchResult !== '') {
                // 完整匹配某个结束标签 (</thought> 或 </think>)
                this.state = 'text'
                this.pendingBuffer = ''
            }
            // matchResult === '' 表示前缀匹配，继续等待更多字符
        } else {
            // 不匹配任何结束标签，把 pending 内容作为思考内容
            if (char === '<') {
                // 将 pending 中除了最后 '<' 之外的内容作为思考内容
                this.thoughtBuffer += this.pendingBuffer.slice(0, -1)
                this.pendingBuffer = '<'
                // 保持在 closing_tag 状态
            } else {
                // 普通字符，全部作为思考内容
                this.thoughtBuffer += this.pendingBuffer
                this.pendingBuffer = ''
                this.state = 'thinking'
            }
        }
    }

    /**
     * 获取当前解析结果
     * 
     * 关键：pending 中的内容绝不渲染，直到标签完全确认
     */
    getResult(): ParsedContent {
        return {
            thought: this.thoughtBuffer,
            content: this.contentBuffer,
            // 正在思考 = 状态在 thinking 或 closing_tag（等待关闭）
            isThinking: this.state === 'thinking' || this.state === 'closing_tag',
        }
    }

    /**
     * 获取 pending 内容（用于调试）
     */
    getPending(): string {
        return this.pendingBuffer
    }

    /**
     * 重置解析器状态
     */
    reset(): void {
        this.state = 'text'
        this.thoughtBuffer = ''
        this.contentBuffer = ''
        this.pendingBuffer = ''
    }
}

/**
 * 一次性解析完整消息内容
 */
export function parseMessageContent(rawContent: string): ParsedContent {
    const parser = new ThinkingStreamParser()
    return parser.process(rawContent)
}

/**
 * 完整的消息解析结果（兼容旧接口）
 */
export interface ParsedMessage {
    thought: string | null
    answer: string
    isThinking: boolean
}

/**
 * 解析消息内容，分离思考过程和最终回复
 * 使用状态机解析器，保证不会泄露标签
 */
export function parseMessage(content: string): ParsedMessage {
    const parser = new ThinkingStreamParser()
    const result = parser.process(content)

    return {
        thought: result.thought || null,
        answer: result.content,
        isThinking: result.isThinking
    }
}
