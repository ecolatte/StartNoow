import { useMemo, useRef } from 'react'
import { ThinkingStreamParser, type ParsedContent } from '@/lib/ai/parser'

export interface ThinkingStreamResult {
    /** 干净的回复内容（不含任何标签） */
    content: string
    /** 思考内容 */
    thought: string
    /** 是否正在思考中 */
    isThinking: boolean
}

/**
 * 流式思考解析 Hook
 * 
 * 使用状态机解析器处理流式消息内容，
 * 确保标签完全闭合前不会泄露到屏幕上
 * 
 * @param rawContent - 原始消息内容（可能包含 <thought> 标签）
 * @param messageId - 消息 ID，用于重置解析器
 */
export function useThinkingStream(
    rawContent: string,
    messageId: string
): ThinkingStreamResult {
    // 为每个消息维护一个解析器实例
    const parserRef = useRef<ThinkingStreamParser | null>(null)
    const lastMessageIdRef = useRef<string>('')

    // 当消息 ID 变化时，重置解析器
    if (lastMessageIdRef.current !== messageId) {
        parserRef.current = new ThinkingStreamParser()
        lastMessageIdRef.current = messageId
    }

    // 确保解析器存在
    if (!parserRef.current) {
        parserRef.current = new ThinkingStreamParser()
    }

    // 解析内容
    const result = useMemo((): ThinkingStreamResult => {
        // 每次都重新解析完整内容（因为内容是累积的）
        const parser = new ThinkingStreamParser()
        const parsed = parser.process(rawContent)

        return {
            content: parsed.content,
            thought: parsed.thought,
            isThinking: parsed.isThinking,
        }
    }, [rawContent])

    return result
}

/**
 * 批量解析消息的 Hook
 * 用于一次性解析多条消息
 */
export function useParseMessages<T extends { id: string; content: string }>(
    messages: T[]
): Map<string, ThinkingStreamResult> {
    return useMemo(() => {
        const results = new Map<string, ThinkingStreamResult>()

        for (const message of messages) {
            const parser = new ThinkingStreamParser()
            const parsed = parser.process(message.content)

            results.set(message.id, {
                content: parsed.content,
                thought: parsed.thought,
                isThinking: parsed.isThinking,
            })
        }

        return results
    }, [messages])
}
