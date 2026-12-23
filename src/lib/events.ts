/**
 * 编辑器事件总线
 * 用于 AI Panel 与编辑器之间的通信
 */

// ============================================
// 编辑器状态类型（用于 AI 上下文注入）
// ============================================
export interface EditorState {
    /** 文档完整内容 (HTML) */
    fullContent: string
    /** 文档纯文本内容 */
    plainText: string
    /** 当前选中的文本 */
    selectedText: string
    /** 光标位置 */
    cursorPosition: number
    /** 文档是否为空 */
    isEmpty: boolean
    /** 文档字符数 */
    charCount: number
    /** 完整 JSON 结构 (ProseMirror Document Model) */
    jsonContent?: object
    /** 文档大纲（标题层级） */
    outline?: Array<{
        level: number
        text: string
        position: number
    }>
}

// ============================================
// 全能文档操作事件类型
// ============================================
export interface ManipulateDocumentEvent {
    action: 'overwrite' | 'insert' | 'replace'
    content: string
    /** 仅 replace 模式需要 - 替换范围策略 */
    scope?: 'selection' | 'first' | 'all'
    /** 仅 replace 模式需要 - 要被替换的原文本 */
    targetText?: string
    /** 请求ID，用于匹配结果回调 */
    requestId?: string
}

// 旧版事件类型（保持兼容）
export interface EditorChangeEvent {
    operation: 'replace' | 'append' | 'insert'
    content: string
    thought?: string
    /** 高亮持续时间（毫秒），默认 2000 */
    highlightDuration?: number
    /** 来源标识 */
    source?: 'ai-panel' | 'ai-generate' | 'ai-edit'
}

// ============================================
// 触发 AI 助手事件
// ============================================
export interface TriggerAiAgentEvent {
    command: string
    text: string
    mode?: 'chat' | 'execute' // chat: 填入输入框, execute: 直接发送
}

// 事件名称常量
export const EDITOR_EVENTS = {
    APPLY_EDITOR_CHANGE: 'APPLY_EDITOR_CHANGE',
    MANIPULATE_DOCUMENT: 'MANIPULATE_DOCUMENT',
    MANIPULATE_DOCUMENT_RESULT: 'MANIPULATE_DOCUMENT_RESULT',
    GET_EDITOR_STATE: 'GET_EDITOR_STATE',
    TRIGGER_AI_AGENT: 'TRIGGER_AI_AGENT',
    OPEN_LIST_MENU: 'OPEN_LIST_MENU',
    TRIGGER_TASK_CREATOR: 'TRIGGER_TASK_CREATOR',
} as const

// ============================================
// 触发任务创建事件
// ============================================
export interface TriggerTaskCreatorEvent {
    x: number
    y: number
}

/**
 * 触发任务创建器事件
 */
export function emitTriggerTaskCreator(payload: TriggerTaskCreatorEvent) {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(EDITOR_EVENTS.TRIGGER_TASK_CREATOR, {
        detail: payload,
    })
    window.dispatchEvent(event)
}

/**
 * 监听任务创建器事件
 */
export function onTriggerTaskCreator(callback: (payload: TriggerTaskCreatorEvent) => void) {
    if (typeof window === 'undefined') return () => { }

    const handler = (event: CustomEvent<TriggerTaskCreatorEvent>) => {
        callback(event.detail)
    }

    window.addEventListener(
        EDITOR_EVENTS.TRIGGER_TASK_CREATOR,
        handler as EventListener
    )

    return () => {
        window.removeEventListener(
            EDITOR_EVENTS.TRIGGER_TASK_CREATOR,
            handler as EventListener
        )
    }
}

// ============================================
// 文档操作结果类型
// ============================================
export interface ManipulateDocumentResult {
    success: boolean
    requestId: string
    error?: string
    action?: string
}

// ============================================
// 打开列表编号菜单事件
// ============================================
export interface OpenListMenuEvent {
    pos: number
    dom: HTMLElement
    mouseX: number
    mouseY: number
}

// ============================================
// 全局编辑器状态获取器
// ============================================
let editorStateGetter: (() => EditorState | null) | null = null

/**
 * 注册编辑器状态获取器（由 AiEditor 调用）
 */
export function registerEditorStateGetter(getter: () => EditorState | null) {
    editorStateGetter = getter
}

/**
 * 获取当前编辑器状态（由 AiPanel 调用）
 */
export function getEditorState(): EditorState | null {
    return editorStateGetter?.() ?? null
}

/**
 * 触发全能文档操作事件（简单版，无回调）
 */
export function emitManipulateDocument(payload: ManipulateDocumentEvent) {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(EDITOR_EVENTS.MANIPULATE_DOCUMENT, {
        detail: payload,
    })
    window.dispatchEvent(event)
}

/**
 * 触发全能文档操作事件（带结果回调，返回 Promise）
 * @param payload 操作参数
 * @param timeout 超时时间（毫秒），默认 5000
 */
export function emitManipulateDocumentWithCallback(
    payload: Omit<ManipulateDocumentEvent, 'requestId'>,
    timeout = 5000
): Promise<ManipulateDocumentResult> {
    if (typeof window === 'undefined') {
        return Promise.resolve({ success: false, requestId: '', error: '非浏览器环境' })
    }

    // 检查编辑器是否可用
    const editorState = getEditorState()
    if (!editorState) {
        return Promise.resolve({
            success: false,
            requestId: '',
            error: '编辑器未就绪，请先打开文档'
        })
    }

    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

    return new Promise((resolve) => {
        let resolved = false

        // 设置超时
        const timeoutId = setTimeout(() => {
            if (!resolved) {
                resolved = true
                window.removeEventListener(EDITOR_EVENTS.MANIPULATE_DOCUMENT_RESULT, handler as EventListener)
                resolve({ success: false, requestId, error: '操作超时，编辑器可能未响应' })
            }
        }, timeout)

        // 监听结果
        const handler = (event: CustomEvent<ManipulateDocumentResult>) => {
            if (event.detail.requestId === requestId && !resolved) {
                resolved = true
                clearTimeout(timeoutId)
                window.removeEventListener(EDITOR_EVENTS.MANIPULATE_DOCUMENT_RESULT, handler as EventListener)
                resolve(event.detail)
            }
        }

        window.addEventListener(EDITOR_EVENTS.MANIPULATE_DOCUMENT_RESULT, handler as EventListener)

        // 发送事件
        const event = new CustomEvent(EDITOR_EVENTS.MANIPULATE_DOCUMENT, {
            detail: { ...payload, requestId },
        })
        window.dispatchEvent(event)
    })
}

/**
 * 发送文档操作结果事件（由编辑器调用）
 */
export function emitManipulateDocumentResult(result: ManipulateDocumentResult) {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(EDITOR_EVENTS.MANIPULATE_DOCUMENT_RESULT, {
        detail: result,
    })
    window.dispatchEvent(event)
}

/**
 * 监听全能文档操作事件
 */
export function onManipulateDocument(callback: (payload: ManipulateDocumentEvent) => void) {
    if (typeof window === 'undefined') return () => { }

    const handler = (event: CustomEvent<ManipulateDocumentEvent>) => {
        callback(event.detail)
    }

    window.addEventListener(
        EDITOR_EVENTS.MANIPULATE_DOCUMENT,
        handler as EventListener
    )

    return () => {
        window.removeEventListener(
            EDITOR_EVENTS.MANIPULATE_DOCUMENT,
            handler as EventListener
        )
    }
}

/**
 * 触发编辑器内容更新事件（旧版，保持兼容）
 */
export function emitEditorChange(payload: EditorChangeEvent) {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(EDITOR_EVENTS.APPLY_EDITOR_CHANGE, {
        detail: payload,
    })
    window.dispatchEvent(event)
}

/**
 * 监听编辑器内容更新事件
 */
export function onEditorChange(callback: (payload: EditorChangeEvent) => void) {
    if (typeof window === 'undefined') return () => { }

    const handler = (event: CustomEvent<EditorChangeEvent>) => {
        callback(event.detail)
    }

    window.addEventListener(
        EDITOR_EVENTS.APPLY_EDITOR_CHANGE,
        handler as EventListener
    )

    return () => {
        window.removeEventListener(
            EDITOR_EVENTS.APPLY_EDITOR_CHANGE,
            handler as EventListener
        )
    }
}

/**
 * 触发 AI 助手事件
 */
export function emitTriggerAiAgent(payload: TriggerAiAgentEvent) {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(EDITOR_EVENTS.TRIGGER_AI_AGENT, {
        detail: payload,
    })
    window.dispatchEvent(event)
}

/**
 * 监听 AI 助手触发事件
 */
export function onTriggerAiAgent(callback: (payload: TriggerAiAgentEvent) => void) {
    if (typeof window === 'undefined') return () => { }

    const handler = (event: CustomEvent<TriggerAiAgentEvent>) => {
        callback(event.detail)
    }

    window.addEventListener(
        EDITOR_EVENTS.TRIGGER_AI_AGENT,
        handler as EventListener
    )

    return () => {
        window.removeEventListener(
            EDITOR_EVENTS.TRIGGER_AI_AGENT,
            handler as EventListener
        )
    }
}

/**
 * 触发打开列表菜单事件
 */
export function emitOpenListMenu(payload: OpenListMenuEvent) {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(EDITOR_EVENTS.OPEN_LIST_MENU, {
        detail: payload,
    })
    window.dispatchEvent(event)
}

/**
 * 监听打开列表菜单事件
 */
export function onOpenListMenu(callback: (payload: OpenListMenuEvent) => void) {
    if (typeof window === 'undefined') return () => { }

    const handler = (event: CustomEvent<OpenListMenuEvent>) => {
        callback(event.detail)
    }

    window.addEventListener(
        EDITOR_EVENTS.OPEN_LIST_MENU,
        handler as EventListener
    )

    return () => {
        window.removeEventListener(
            EDITOR_EVENTS.OPEN_LIST_MENU,
            handler as EventListener
        )
    }
}

// ============================================
// 打开 Block Handle 菜单事件
// ============================================
export interface OpenBlockMenuEvent {
    pos: number // The start position of the block
    dom: HTMLElement // The block handle DOM element DOM
    mouseX: number
    mouseY: number
}

export const BLOCK_EVENTS = {
    OPEN_BLOCK_MENU: 'OPEN_BLOCK_MENU',
} as const

/**
 * 触发打开 Block 菜单事件
 */
export function emitOpenBlockMenu(payload: OpenBlockMenuEvent) {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(BLOCK_EVENTS.OPEN_BLOCK_MENU, {
        detail: payload,
    })
    window.dispatchEvent(event)
}

/**
 * 监听打开 Block 菜单事件
 */
export function onOpenBlockMenu(callback: (payload: OpenBlockMenuEvent) => void) {
    if (typeof window === 'undefined') return () => { }

    const handler = (event: CustomEvent<OpenBlockMenuEvent>) => {
        callback(event.detail)
    }

    window.addEventListener(
        BLOCK_EVENTS.OPEN_BLOCK_MENU,
        handler as EventListener
    )

    return () => {
        window.removeEventListener(
            BLOCK_EVENTS.OPEN_BLOCK_MENU,
            handler as EventListener
        )
    }
}

// ============================================
// 编辑器滚动联动事件（用于 Artifact <-> Editor 同步）
// ============================================
export interface ScrollToTextEvent {
    text: string
    highlight?: boolean
}

export const SCROLL_EVENTS = {
    SCROLL_TO_TEXT: 'EDITOR_SCROLL_TO_TEXT',
    CLEAR_HIGHLIGHT: 'EDITOR_CLEAR_HIGHLIGHT',
} as const

/**
 * 触发滚动到指定文本事件
 */
export function emitScrollToText(payload: ScrollToTextEvent) {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(SCROLL_EVENTS.SCROLL_TO_TEXT, {
        detail: payload,
    })
    window.dispatchEvent(event)
}

/**
 * 监听滚动到指定文本事件
 */
export function onScrollToText(callback: (payload: ScrollToTextEvent) => void) {
    if (typeof window === 'undefined') return () => { }

    const handler = (event: CustomEvent<ScrollToTextEvent>) => {
        callback(event.detail)
    }

    window.addEventListener(
        SCROLL_EVENTS.SCROLL_TO_TEXT,
        handler as EventListener
    )

    return () => {
        window.removeEventListener(
            SCROLL_EVENTS.SCROLL_TO_TEXT,
            handler as EventListener
        )
    }
}

/**
 * 触发清除高亮事件
 */
export function emitClearHighlight() {
    if (typeof window === 'undefined') return

    const event = new CustomEvent(SCROLL_EVENTS.CLEAR_HIGHLIGHT, {})
    window.dispatchEvent(event)
}

/**
 * 监听清除高亮事件
 */
export function onClearHighlight(callback: () => void) {
    if (typeof window === 'undefined') return () => { }

    const handler = () => {
        callback()
    }

    window.addEventListener(
        SCROLL_EVENTS.CLEAR_HIGHLIGHT,
        handler as EventListener
    )

    return () => {
        window.removeEventListener(
            SCROLL_EVENTS.CLEAR_HIGHLIGHT,
            handler as EventListener
        )
    }
}

export interface AiTaskMutationRefreshEvent {
    taskId?: string | null
    projectId?: string | null
}

export function emitAiTaskMutationRefresh(payload: AiTaskMutationRefreshEvent) {
    if (typeof window === 'undefined') return

    const detail = {
        ...(payload.taskId ? { taskId: payload.taskId } : {}),
        ...(payload.projectId ? { projectId: payload.projectId } : {}),
    }

    window.dispatchEvent(new CustomEvent('ai-refresh-tasks', { detail }))

    if (payload.taskId) {
        window.dispatchEvent(new CustomEvent('ai-refresh-task', { detail }))
    }

    if (payload.projectId) {
        window.dispatchEvent(new CustomEvent('ai-refresh-project', { detail }))
    }
}
