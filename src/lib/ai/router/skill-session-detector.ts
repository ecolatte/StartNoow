/**
 * Skill Session Detector
 * 检测是否处于 Skill 多轮对话 session 中
 * 
 * 问题背景：
 * - Skill 执行是多轮对话（如项目规划需要收集用户输入）
 * - 但 Router 每次请求都独立分类意图
 * - 导致 Skill 中断：用户回答 SMART 问题时被错误分类为 create_task
 * 
 * 解决方案：
 * - 在 Router 分类前检测是否处于 skill session
 * - 如果是，跳过意图分类，直接继续 skill 对话
 * - 🆕 新增：检测页面切换，判断是否应该中断当前 Skill
 */

import {
    checkContextBoundary,
    needsBoundaryCheck,
    type PageChangeInfo,
    type ContextBoundaryResult,
} from './context-boundary-detector'

// ============================================
// Types
// ============================================

/**
 * Skill Session 检测选项
 */
export interface SkillSessionDetectOptions {
    /** 页面变化信息 */
    pageChangeInfo?: PageChangeInfo
}

/**
 * Skill Session 检测结果
 */
export interface SkillSessionDetection {
    /** 是否处于活跃的 skill session */
    isActive: boolean
    /** Skill 或专家角色 ID；项目规划会话统一使用 project-manager */
    skillId?: string
    /** Skill 工具名称 */
    skillToolName?: string
    /** Skill 最近的响应（用于上下文延续） */
    lastSkillResponse?: string
    /** 检测原因 */
    reason?: string
    /** 🆕 Skill 是否因页面切换被中断 */
    wasInterrupted?: boolean
    /** 🆕 中断原因 */
    interruptReason?: string
    /** 🆕 边界检测结果 */
    boundaryResult?: ContextBoundaryResult
    /** 🆕 确认状态（用于 doc-assistant 确认机制） */
    confirmationState?: SkillConfirmationState
    /** 🆕 是否应该禁用工具（基于确认状态） */
    shouldDisableTools?: boolean
}

/**
 * Skill 确认状态
 * 用于追踪 doc-assistant 等需要用户确认的 Skill 的当前状态
 */
export type SkillConfirmationState =
    | 'awaiting_confirmation'  // AI 正在等待用户确认
    | 'user_confirmed'          // 用户已确认，可以执行
    | 'user_modified'           // 用户提出修改意见
    | 'none'                    // 无特殊状态

/**
 * Doc-Assistant 确认检测结果
 */
export interface DocAssistantConfirmationResult {
    /** 确认状态 */
    state: SkillConfirmationState
    /** 是否应该禁用工具 */
    shouldDisableTools: boolean
    /** 检测原因 */
    reason: string
}

/**
 * 消息结构（简化版）
 */
interface ChatMessage {
    role: 'user' | 'assistant' | 'tool' | 'system'
    content?: string | Array<{ type: string; text?: string; toolName?: string; result?: unknown }>
    tool_calls?: Array<{
        id?: string
        function?: { name: string; arguments?: string }
        name?: string
    }>
}

// ============================================
// Skill Tool Mappings
// ============================================

const PROJECT_MANAGER_SESSION_ID = 'project-manager'

/**
 * Skill 工具名称到 Skill ID 的映射
 */
const SKILL_TOOL_TO_ID: Record<string, string> = {
    skill_deep_researcher: 'deep-researcher',
    skill_doc_assistant: 'doc-assistant',  // 新的统一技能
    // 保留旧映射用于向后兼容
    skill_doc_coauthor: 'doc-assistant',
    skill_doc_polisher: 'doc-assistant',
    skill_doc_editor: 'doc-assistant',
    skill_contract_reviewer: 'contract-reviewer',
    skill_daily_scheduler: 'daily-scheduler',
    skill_cycle_planner: 'cycle-planner',
}

/**
 * 需要多轮对话的 Skill 列表
 * 这些 Skill 可能在第一轮返回询问，需要用户继续输入
 */
const MULTI_TURN_SKILLS = new Set([
    'skill_doc_assistant',    // 文档助手可能需要多轮交互
    'skill_doc_coauthor',     // 向后兼容：文档协作可能需要多轮修改
    'skill_contract_reviewer', // 合同审核需要询问用户立场
])

/**
 * Skill 询问的特征模式
 * 如果 Skill 返回的内容匹配这些模式，说明在等待用户输入
 */
const SKILL_ASKING_PATTERNS = [
    // 项目规划的 SMART 问题
    /请.*回答.*问题/,
    /请.*提供.*信息/,
    /\*\*具体性.*Specific/,
    /\*\*可衡量.*Measurable/,
    /请.*明确.*目标/,
    // 🆕 项目规划预览后的确认等待
    /这个规划可以吗/,
    /确认后.*创建/,
    /确认后.*执行/,
    /确认后.*写入/,
    /确认后我/,
    /规划.*如何/,
    /可以.*开始/,
    /没问题.*执行/,
    /为了帮您规划/,
    /我需要先了解/,
    /您可以.*描述/,
    /规划草案.*确认/,
    /如果.*对这个规划.*(修改意见|细节).*(告诉我|提出|补充)/,
    /如果您对这个规划有任何修改意见或需要进一步的细节/,
    /如有.*(修改意见|补充).*(告诉我|说明)/,
    // 通用询问模式
    /请问/,
    /请告诉我/,
    /请描述/,
    /你希望/,
    /你想要/,
    /你需要/,
    // 问号结尾的问题
    /.*[？?]$/m,
]

/**
 * Project Manager 响应特征模式
 * 当上一条 assistant 明显处于“项目规划预览/确认”阶段时，
 * 即使最近 user 文本没有命中触发词，也应继续保持项目经理会话。
 */
const PROJECT_MANAGER_ASSISTANT_PATTERNS = [
    /项目规划/,
    /里程碑/,
    /阶段\s*\d+/,
    /WBS/i,
    /这个规划可以吗/,
    /这个规划/,
    /为了帮您规划/,
    /我需要先了解/,
    /规划草案/,
    /供您确认/,
    /确认后.*创建/,
    /确认后.*立即创建/,
    /需要我.*创建.*任务/,
    /对这个规划.*(修改意见|细节)/,
]

/**
 * Skill 完成的特征模式
 * 如果 Skill 返回的内容匹配这些模式，说明任务已完成
 * 
 * ⚠️ 注意：需要精确匹配完成信号，避免误判
 * - "文档创建成功" 后面可能还有后续操作（如写入内容），不应视为完成
 * - "项目规划完成" 是明确的完成信号
 */
const SKILL_COMPLETED_PATTERNS = [
    // 项目规划完成
    /项目规划(已)?完成/,
    /规划(已)?全部完成/,
    /所有任务(已)?创建完成/,
    // 文档写入完成
    /文档(已)?写入完毕/,
    /内容(已)?全部写入/,
    /文档编辑(已)?完成/,
    // 通用完成信号（需要更完整的上下文）
    /^✅\s*(已完成|完成|Done)/m,
    /全部(已)?完成/,
    // 明确的结束语
    /以上是.*完整.*(方案|报告|文档)/,
    /如有.*调整.*请/,
]

// ============================================
// Detection Logic
// ============================================

/**
 * 检测是否处于 Skill 多轮对话 session
 * 
 * 新的检测策略（适配 Prompt 扩展模式）：
 * 1. 检查最近的 assistant 消息是否在"询问"用户（问号结尾、请提供等）
 * 2. 检查之前的 user 消息是否触发了 skill（包含规划、分析等关键词）
 * 3. 如果两者都满足，且最近消息非"完成"状态，则认为在 skill session 中
 * 4. 🆕 如果检测到活跃 Skill 但页面发生了不相关切换，则中断 Skill
 * 
 * @param messages 消息历史（按时间顺序，最新的在后面）
 * @param options 检测选项（包含页面变化信息）
 * @returns 检测结果
 */
export function detectSkillSession(
    messages: ChatMessage[],
    options: SkillSessionDetectOptions = {}
): SkillSessionDetection {
    if (!messages || messages.length < 2) {
        return { isActive: false, reason: 'Not enough messages' }
    }

    // 检查最近 10 条消息，避免项目规划长回复后触发词被窗口裁掉
    const recentMessages = messages.slice(-10)

    // 1. 首先尝试旧的检测方式（基于 skill_ 工具调用，兼容旧流程）
    let detection = detectByToolCalls(recentMessages)

    // 2. 如果没检测到，尝试新的检测方式（基于 assistant 询问模式）
    if (!detection.isActive) {
        detection = detectByAskingPattern(recentMessages)
    }

    // 3. 🆕 如果检测到活跃 Skill，检查页面切换是否应该中断
    if (detection.isActive && options.pageChangeInfo && needsBoundaryCheck(options.pageChangeInfo)) {
        const boundaryResult = checkContextBoundary(
            detection.skillId,
            options.pageChangeInfo.currentScope,
            options.pageChangeInfo.previousScope
        )

        if (boundaryResult.shouldInterruptSkill) {
            console.log('[SkillSessionDetector] 🔄 Skill interrupted by page switch:', {
                skillId: detection.skillId,
                reason: boundaryResult.reason,
                newContextType: boundaryResult.newContextType,
            })

            return {
                isActive: false,
                skillId: detection.skillId,
                skillToolName: detection.skillToolName,
                lastSkillResponse: detection.lastSkillResponse,
                reason: `Skill interrupted: ${boundaryResult.reason}`,
                wasInterrupted: true,
                interruptReason: boundaryResult.reason,
                boundaryResult,
            }
        } else {
            console.log('[SkillSessionDetector] ✅ Page switch is related, continuing skill:', {
                skillId: detection.skillId,
                reason: boundaryResult.reason,
            })
        }
    }

    if (detection.isActive) {
        console.log('[SkillSessionDetector] Detected active skill session:', detection.skillId)
    }

    return detection
}

/**
 * 基于 skill_ 工具调用检测（兼容旧流程）
 */
function detectByToolCalls(recentMessages: ChatMessage[]): SkillSessionDetection {
    let lastSkillToolCall: { toolName: string; timestamp: number } | null = null
    let lastSkillResponse: string | null = null
    let messagesSinceSkill = 0

    for (let i = recentMessages.length - 1; i >= 0; i--) {
        const msg = recentMessages[i]
        messagesSinceSkill++

        // 检查 assistant 消息中的 tool_calls
        if (msg.role === 'assistant' && msg.tool_calls) {
            for (const toolCall of msg.tool_calls) {
                const toolName = toolCall.function?.name || toolCall.name
                if (toolName && isSkillTool(toolName)) {
                    lastSkillToolCall = { toolName, timestamp: i }
                    break
                }
            }
            if (lastSkillToolCall) break
        }

        // 检查 tool 消息（可能是 skill 的返回结果）
        if (msg.role === 'tool') {
            const content = normalizeContent(msg.content)
            if (content) {
                const toolResults = parseToolResults(msg.content)
                for (const result of toolResults) {
                    if (isSkillTool(result.toolName)) {
                        lastSkillResponse = typeof result.result === 'string'
                            ? result.result
                            : JSON.stringify(result.result)
                        break
                    }
                }
            }
        }

        // 检查 assistant 消息内容
        if (msg.role === 'assistant' && typeof msg.content === 'string') {
            if (lastSkillToolCall && !lastSkillResponse) {
                lastSkillResponse = msg.content
            }
        }
    }

    if (!lastSkillToolCall) {
        return { isActive: false, reason: 'No recent skill tool call found' }
    }

    if (messagesSinceSkill > 3) {
        return { isActive: false, reason: `Skill call too far back (${messagesSinceSkill} messages ago)` }
    }

    // 检查 skill 是否已完成
    if (lastSkillResponse) {
        for (const pattern of SKILL_COMPLETED_PATTERNS) {
            if (pattern.test(lastSkillResponse)) {
                return { isActive: false, reason: 'Skill appears to be completed' }
            }
        }

        for (const pattern of SKILL_ASKING_PATTERNS) {
            if (pattern.test(lastSkillResponse)) {
                return {
                    isActive: true,
                    skillId: SKILL_TOOL_TO_ID[lastSkillToolCall.toolName],
                    skillToolName: lastSkillToolCall.toolName,
                    lastSkillResponse,
                    reason: 'Skill is asking for user input (tool-based)',
                }
            }
        }
    }

    if (MULTI_TURN_SKILLS.has(lastSkillToolCall.toolName)) {
        return {
            isActive: true,
            skillId: SKILL_TOOL_TO_ID[lastSkillToolCall.toolName],
            skillToolName: lastSkillToolCall.toolName,
            lastSkillResponse: lastSkillResponse || undefined,
            reason: 'Multi-turn skill recently called',
        }
    }

    return { isActive: false, reason: 'Skill call found but not in multi-turn mode' }
}

/**
 * Skill 触发关键词（用于检测之前的 user 消息是否触发了 skill）
 */
const SKILL_TRIGGER_PATTERNS: { patterns: RegExp[]; skillId: string }[] = [
    {
        // 项目规划统一交给 project-manager，避免回落到旧项目规划 Skill
        patterns: [
            /规划.*项目/,
            /项目.*规划/,
            /帮我规划/,
            /制定.*计划/,
            /拆分.*任务/,
            /里程碑/,
            /WBS/i,
        ],
        skillId: PROJECT_MANAGER_SESSION_ID,
    },
    {
        // 周计划
        patterns: [
            /周.*计划/,
            /本周.*安排/,
            /下周.*计划/,
            /工作.*负载/,
            /IRS|PRS/i,
        ],
        skillId: 'cycle-planner',
    },
    {
        // 日程安排
        patterns: [
            /安排.*日程/,
            /日程.*安排/,
            /今天.*安排/,
            /帮我安排/,
        ],
        skillId: 'daily-scheduler',
    },
    {
        // 文档操作（统一处理：写、改、润色）
        patterns: [
            /写.*文档/,
            /帮我写/,
            /撰写/,
            /起草.*提案/,
            /修改.*文档/,
            /编辑.*文档/,
            /改一下/,
            /更新.*内容/,
            /润色/,
            /优化.*文字/,
            /改善.*表达/,
            /draft.*document/i,
            /write.*spec/i,
            /fix.*typo/i,
            /polish/i,
        ],
        skillId: 'doc-assistant',
    },
    {
        // 合同审核
        patterns: [
            /审核.*合同/,
            /合同.*风险/,
            /看.*合同/,
            /review.*contract/i,
        ],
        skillId: 'contract_reviewer',
    },
    {
        // 深度研究
        patterns: [
            /深度.*研究/,
            /帮我.*调研/,
            /研究.*一下/,
            /竞品.*分析/,
            /市场.*调研/,
            /research.*topic/i,
            /deep.*dive/i,
        ],
        skillId: 'deep_researcher',
    },
]

/**
 * 基于 assistant 询问模式检测（适配 Prompt 扩展模式）
 */
function detectByAskingPattern(recentMessages: ChatMessage[]): SkillSessionDetection {
    // 找到最近的 assistant 消息
    let lastAssistantContent: string | null = null
    let foundAssistantIndex = -1

    for (let i = recentMessages.length - 1; i >= 0; i--) {
        const msg = recentMessages[i]
        if (msg.role === 'assistant' && typeof msg.content === 'string' && msg.content.trim()) {
            lastAssistantContent = msg.content
            foundAssistantIndex = i
            break
        }
    }

    if (!lastAssistantContent || foundAssistantIndex === -1) {
        return { isActive: false, reason: 'No recent assistant message' }
    }

    // 🆕 调试日志：输出 AI 响应内容（截取末尾）
    console.log('[SkillSessionDetector] 🔍 Last assistant message (tail):', lastAssistantContent.slice(-200))

    const latestUserMessageAfterAssistant = findLatestUserMessageAfter(recentMessages, foundAssistantIndex)
    const isProjectManagerSignature = PROJECT_MANAGER_ASSISTANT_PATTERNS.some((pattern) =>
        pattern.test(lastAssistantContent!)
    )

    // 检查 assistant 是否在询问
    let isAsking = false
    let matchedPattern: string | null = null
    for (const pattern of SKILL_ASKING_PATTERNS) {
        if (pattern.test(lastAssistantContent)) {
            isAsking = true
            matchedPattern = pattern.toString()
            break
        }
    }

    console.log('[SkillSessionDetector] 🔍 Is asking:', isAsking, matchedPattern ? `(matched: ${matchedPattern})` : '')

    if (!isAsking) {
        // 即使 assistant 没有明确问号，如果是项目规划预览且用户给了短确认，也继续会话
        if (isProjectManagerSignature && latestUserMessageAfterAssistant) {
            const trimmedUserReply = latestUserMessageAfterAssistant.trim()
            const isUserConfirmation = USER_CONFIRMATION_PATTERNS.some((pattern) =>
                pattern.test(trimmedUserReply)
            )
            const isUserExitIntent = EXIT_PATTERNS.some((pattern) => pattern.test(trimmedUserReply))
            if (isUserConfirmation) {
                console.log('[SkillSessionDetector] ✅ Continue project-manager by user confirmation reply:', trimmedUserReply)
                return {
                    isActive: true,
                    skillId: PROJECT_MANAGER_SESSION_ID,
                    lastSkillResponse: lastAssistantContent,
                    reason: 'Detected user confirmation after project-manager preview',
                }
            }
            if (!isUserExitIntent) {
                console.log('[SkillSessionDetector] ✅ Continue project-manager by assistant planning signature')
                return {
                    isActive: true,
                    skillId: PROJECT_MANAGER_SESSION_ID,
                    lastSkillResponse: lastAssistantContent,
                    reason: 'Detected ongoing project-manager planning stage',
                }
            }
        }
        return { isActive: false, reason: 'Assistant is not asking' }
    }

    // 优先识别项目经理的典型“规划预览 + 确认”响应，
    // 避免因用户后续消息不含触发词而误退出 Skill 会话。
    if (isProjectManagerSignature) {
        console.log('[SkillSessionDetector] ✅ Detected project-manager from assistant signature')
        return {
            isActive: true,
            skillId: PROJECT_MANAGER_SESSION_ID,
            lastSkillResponse: lastAssistantContent,
            reason: 'Detected project-manager from assistant asking signature',
        }
    }

    // 检查是否已完成
    for (const pattern of SKILL_COMPLETED_PATTERNS) {
        if (pattern.test(lastAssistantContent)) {
            console.log('[SkillSessionDetector] 🔍 Skill completed, matched:', pattern.toString())
            return { isActive: false, reason: 'Skill appears to be completed' }
        }
    }

    // 查找之前的 user 消息，检测是否触发了 skill
    for (let i = foundAssistantIndex - 1; i >= 0; i--) {
        const msg = recentMessages[i]
        if (msg.role === 'user') {
            const userContent = normalizeContent(msg.content)
            if (!userContent) continue

            console.log('[SkillSessionDetector] 🔍 Checking user message for trigger:', userContent.slice(0, 100))

            // 检查是否匹配 skill 触发模式
            for (const { patterns, skillId } of SKILL_TRIGGER_PATTERNS) {
                for (const pattern of patterns) {
                    if (pattern.test(userContent)) {
                        console.log('[SkillSessionDetector] ✅ Found skill trigger:', skillId, pattern.toString())
                        return {
                            isActive: true,
                            skillId,
                            lastSkillResponse: lastAssistantContent,
                            reason: `Detected skill "${skillId}" from user trigger + assistant asking`,
                        }
                    }
                }
            }
        }
    }

    console.log('[SkillSessionDetector] 🔍 No skill trigger found in user messages')
    return { isActive: false, reason: 'No skill trigger found in user messages' }
}

// ============================================
// Helper Functions
// ============================================

/**
 * 判断是否是 Skill 工具
 */
function isSkillTool(toolName: string): boolean {
    return Object.prototype.hasOwnProperty.call(SKILL_TOOL_TO_ID, toolName)
}

/**
 * 规范化消息内容为字符串
 */
function normalizeContent(content: ChatMessage['content']): string {
    if (!content) return ''
    if (typeof content === 'string') return stripActiveContextTag(content)
    if (Array.isArray(content)) {
        return stripActiveContextTag(content
            .filter(c => c.type === 'text' && c.text)
            .map(c => c.text)
            .join('\n'))
    }
    return ''
}

function stripActiveContextTag(input: string): string {
    return input
        .replace(/<active_context\b[^>]*\/>/gi, '')
        .replace(/<active_context\b[^>]*>[\s\S]*?<\/active_context>/gi, '')
        .trim()
}

function findLatestUserMessageAfter(recentMessages: ChatMessage[], index: number): string | null {
    for (let i = recentMessages.length - 1; i > index; i--) {
        const msg = recentMessages[i]
        if (msg.role !== 'user') continue
        const content = normalizeContent(msg.content)
        if (!content) continue
        return content
    }
    return null
}

// ============================================
// Doc-Assistant 确认机制
// ============================================

/**
 * AI 等待确认的特征模式
 * 当 AI 输出分析方案后，通常会以这些模式结尾表示等待用户确认
 */
const AWAITING_CONFIRMATION_PATTERNS = [
    /确认后我直接帮你优化/,
    /确认后.*开始/,
    /如果.*没问题.*开始/,
    /你确认.*执行/,
    /确认.*继续/,
    /确认.*进行/,
    /没问题.*执行/,
    /可以.*开始/,
    /请确认/,
    /是否.*继续/,
    /是否.*开始/,
    /是否.*执行/,
    /你觉得.*如何/,
    /你看.*可以吗/,
    /如果.*同意.*开始/,
]

/**
 * 用户确认的特征模式
 * 短句确认性回复，表示用户同意执行
 */
const USER_CONFIRMATION_PATTERNS = [
    /^(好的?|可以|行|OK|ok|确认|开始|执行|优化吧|没问题|就这样|同意|继续|开始吧|执行吧)[。！!？,，]*$/i,
    /^继续$/,
    /^开始优化$/,
    /^开始执行$/,
    /^执行$/,
    /^好$/,
    /^是$/,
    /^对$/,
    /^嗯$/,
    /^go$/i,
    /^yes$/i,
    /^sure$/i,
]

/**
 * 用户修改意见的特征模式
 * 表示用户不完全同意，提出了修改意见
 */
const USER_MODIFICATION_PATTERNS = [
    /不需要/,
    /去掉/,
    /删除/,
    /不要.*了/,
    /修改/,
    /调整/,
    /改一下/,
    /换成/,
    /第.*点/,
    /第.*条/,
    /但是/,
    /不过/,
    /另外/,
    /还有/,
    /补充/,
]

/**
 * 文档优化请求的特征模式
 * 用于检测当前用户消息是否是首次优化请求
 */
const DOC_OPTIMIZATION_REQUEST_PATTERNS = [
    /优化.*文档/,
    /文档.*优化/,
    /帮我优化/,
    /润色/,
    /改善.*表达/,
    /提升.*质量/,
    /整体.*优化/,
    /全面.*优化/,
    /帮我改/,
    /帮我修改/,
]

/**
 * 检测 Doc-Assistant 确认状态
 * 用于动态决定是否禁用工具调用
 * 
 * @param messages 消息历史（按时间顺序，最新的在后面）
 * @param currentUserMessage 当前用户消息
 * @returns 确认检测结果
 */
export function detectDocAssistantConfirmationState(
    messages: ChatMessage[],
    currentUserMessage: string
): DocAssistantConfirmationResult {
    if (!messages || messages.length < 1) {
        return {
            state: 'none',
            shouldDisableTools: false,
            reason: 'No message history',
        }
    }

    const trimmedMessage = currentUserMessage.trim()

    // Step 1: 查找最近的 AI 消息
    let lastAssistantContent: string | null = null
    for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i]
        if (msg.role === 'assistant') {
            lastAssistantContent = normalizeContent(msg.content)
            break
        }
    }

    // Step 2: 检测上一条 AI 消息是否包含"等待确认"模式
    const isAwaitingConfirmation = lastAssistantContent
        ? AWAITING_CONFIRMATION_PATTERNS.some(pattern => pattern.test(lastAssistantContent!))
        : false

    // Step 3: 检测当前用户消息的性质
    const isUserConfirmation = USER_CONFIRMATION_PATTERNS.some(pattern =>
        pattern.test(trimmedMessage)
    )

    const isUserModification = USER_MODIFICATION_PATTERNS.some(pattern =>
        pattern.test(trimmedMessage)
    )

    const isOptimizationRequest = DOC_OPTIMIZATION_REQUEST_PATTERNS.some(pattern =>
        pattern.test(trimmedMessage)
    )

    // Step 4: 根据检测结果决定状态和工具控制

    // 场景 1: AI 在等待确认，用户给出确认 → 允许工具调用
    if (isAwaitingConfirmation && isUserConfirmation) {
        console.log('[DocAssistant] ✅ User confirmed, enabling tools')
        return {
            state: 'user_confirmed',
            shouldDisableTools: false,
            reason: 'User confirmed after AI awaiting',
        }
    }

    // 场景 2: AI 在等待确认，用户提出修改意见 → 禁用工具，让 AI 更新方案
    if (isAwaitingConfirmation && isUserModification) {
        console.log('[DocAssistant] 📝 User requested modifications, disabling tools')
        return {
            state: 'user_modified',
            shouldDisableTools: true,
            reason: 'User requested modifications, AI should update plan',
        }
    }

    // 场景 3: AI 在等待确认，用户既没确认也没修改（可能是新问题）→ 禁用工具
    if (isAwaitingConfirmation && !isUserConfirmation && !isUserModification) {
        console.log('[DocAssistant] ⏳ AI awaiting but user sent new message, disabling tools')
        return {
            state: 'awaiting_confirmation',
            shouldDisableTools: true,
            reason: 'AI still awaiting confirmation',
        }
    }

    // 场景 4: 没有"等待确认"状态，用户发起优化请求 → 禁用工具，让 AI 先输出分析
    if (!isAwaitingConfirmation && isOptimizationRequest) {
        console.log('[DocAssistant] 🔍 New optimization request, disabling tools for analysis')
        return {
            state: 'none',
            shouldDisableTools: true,
            reason: 'First optimization request, AI should analyze first',
        }
    }

    // 其他情况：保持默认行为
    return {
        state: 'none',
        shouldDisableTools: false,
        reason: 'No special confirmation state detected',
    }
}

/**
 * 解析 tool 消息中的工具结果
 */
function parseToolResults(content: ChatMessage['content']): Array<{ toolName: string; result: unknown }> {
    const results: Array<{ toolName: string; result: unknown }> = []

    if (!content) return results

    if (Array.isArray(content)) {
        for (const part of content) {
            if (part.toolName) {
                results.push({
                    toolName: part.toolName,
                    result: part.result,
                })
            }
        }
    }

    return results
}

/**
 * 获取 Skill Session 对应的强制意图
 * 用于让 Router 跳过分类，直接分发到对应的 skill
 */
export function getSkillSessionIntent(detection: SkillSessionDetection): {
    l1: 'skill_execution' | 'expert_consultation'
    l2:
        | 'project_management'
        | 'document_writing'
        | 'deep_research'
        | 'contract_review'
        | 'daily_scheduling'
        | 'cycle_planning'
} | null {
    if (!detection.isActive || !detection.skillId) {
        return null
    }

    return getSessionIntentForSkillId(detection.skillId)
}

export function getSessionIntentForSkillId(skillId: string): {
    l1: 'skill_execution' | 'expert_consultation'
    l2:
        | 'project_management'
        | 'document_writing'
        | 'deep_research'
        | 'contract_review'
        | 'daily_scheduling'
        | 'cycle_planning'
} | null {
    switch (skillId) {
        case PROJECT_MANAGER_SESSION_ID:
            return {
                l1: 'expert_consultation',
                l2: 'project_management',
            }
        case 'deep-researcher':
            return {
                l1: 'skill_execution',
                l2: 'deep_research',
            }
        case 'doc-assistant':
        case 'doc-coauthor':
        case 'doc-polisher':
        case 'doc-editor':
            return {
                l1: 'skill_execution',
                l2: 'document_writing',
            }
        case 'contract-reviewer':
        case 'contract_reviewer':
            return {
                l1: 'skill_execution',
                l2: 'contract_review',
            }
        case 'daily-scheduler':
        case 'daily_scheduler':
            return {
                l1: 'skill_execution',
                l2: 'daily_scheduling',
            }
        case 'cycle-planner':
        case 'cycle_planner':
            return {
                l1: 'skill_execution',
                l2: 'cycle_planning',
            }
        default:
            return null
    }
}

// ============================================
// 恢复/退出意图检测 (Phase 5)
// ============================================

/**
 * 恢复触发词模式
 */
const RESUME_PATTERNS = [
    /^继续$/,
    /^恢复$/,
    /^resume$/i,
    /继续规划/,
    /继续.*项目/,
    /接着刚才/,
    /继续刚才/,
    /刚才.*继续/,
]

/**
 * 退出触发词模式
 */
const EXIT_PATTERNS = [
    /^不做了$/,
    /^取消$/,
    /^算了$/,
    /^exit$/i,
    /^cancel$/i,
    /不用了/,
    /先不.*了/,
    /不要.*了/,
    /停止/,
]

/**
 * 检测恢复意图
 * 用户输入「继续」等词时，表示想恢复之前被中断的 Skill
 */
export function detectResumeIntent(message: string): boolean {
    const trimmed = message.trim()
    return RESUME_PATTERNS.some(pattern => pattern.test(trimmed))
}

/**
 * 检测退出意图
 * 用户输入「不做了」等词时，表示想显式退出当前 Skill
 */
export function detectExitIntent(message: string): boolean {
    const trimmed = message.trim()
    return EXIT_PATTERNS.some(pattern => pattern.test(trimmed))
}

/**
 * Skill 名称映射
 */
const SKILL_ID_TO_NAME: Record<string, string> = {
    [PROJECT_MANAGER_SESSION_ID]: '项目经理',
    'deep-researcher': '深度研究',
    'doc-assistant': '文档助手',
    'doc-coauthor': '文档协作',
    'doc-polisher': '文档润色',
    'doc-editor': '文档编辑',
    'contract-reviewer': '合同审核',
    'contract_reviewer': '合同审核',
    'daily-scheduler': '日程安排',
    'daily_scheduler': '日程安排',
    'cycle-planner': '周期规划',
    'cycle_planner': '周期规划',
}

export function getSkillDisplayName(skillId: string): string {
    return SKILL_ID_TO_NAME[skillId] || skillId
}

/**
 * 被中断的 Skill 信息
 */
export interface InterruptedSkillInfo {
    skillId: string
    skillName: string
    lastResponse: string
    interruptReason: string
}

/**
 * 从消息历史中查找被中断的 Skill
 * 检查最近的消息是否包含中断提示
 */
export function findInterruptedSkill(messages: ChatMessage[]): InterruptedSkillInfo | null {
    if (!messages || messages.length < 2) {
        return null
    }

    // 查找最近的 assistant 消息，检查是否包含「已暂停」提示
    for (let i = messages.length - 1; i >= 0 && i >= messages.length - 5; i--) {
        const msg = messages[i]
        if (msg.role === 'assistant') {
            const content = normalizeContent(msg.content)

            // 检查是否包含暂停提示
            const pauseMatch = content.match(/已暂停[「"'](.+?)[」"']/)
            if (pauseMatch) {
                const skillName = pauseMatch[1]
                // 反向查找 skillId
                const skillId = Object.entries(SKILL_ID_TO_NAME)
                    .find((entry) => entry[1] === skillName)?.[0] || 'unknown'

                return {
                    skillId,
                    skillName,
                    lastResponse: content,
                    interruptReason: '页面切换',
                }
            }
        }
    }

    // 如果没有找到暂停提示，尝试从之前的上下文中检测被中断的 Skill
    // 通过检测是否有 Skill 询问但用户切换了话题
    const recentMessages = messages.slice(-10)
    let lastSkillId: string | null = null
    let lastSkillResponse: string | null = null

    for (let i = 0; i < recentMessages.length; i++) {
        const msg = recentMessages[i]

        if (msg.role === 'assistant') {
            const content = normalizeContent(msg.content)

            // 检测 Skill 询问模式
            for (const pattern of SKILL_ASKING_PATTERNS) {
                if (pattern.test(content)) {
                    // 查找触发这个响应的 Skill
                    for (let j = i - 1; j >= 0; j--) {
                        const prevMsg = recentMessages[j]
                        if (prevMsg.role === 'user') {
                            const userContent = normalizeContent(prevMsg.content)
                            for (const { patterns, skillId } of SKILL_TRIGGER_PATTERNS) {
                                for (const p of patterns) {
                                    if (p.test(userContent)) {
                                        lastSkillId = skillId
                                        lastSkillResponse = content
                                        break
                                    }
                                }
                                if (lastSkillId) break
                            }
                            break
                        }
                    }
                    break
                }
            }
        }
    }

    if (lastSkillId && lastSkillResponse) {
        return {
            skillId: lastSkillId,
            skillName: getSkillDisplayName(lastSkillId),
            lastResponse: lastSkillResponse,
            interruptReason: '用户切换话题',
        }
    }

    return null
}

/**
 * 构建恢复上下文提示
 * 当用户输入「继续」时，注入到 System Prompt
 */
export function buildResumePrompt(info: InterruptedSkillInfo): string {
    return `
<resume_context>
用户正在恢复之前暂停的「${info.skillName}」

暂停原因: ${info.interruptReason}

之前 AI 的最后响应:
${info.lastResponse.slice(0, 500)}${info.lastResponse.length > 500 ? '...' : ''}

请从上次的位置继续，无需重复已问过的问题。直接继续之前的工作流程。
</resume_context>
`
}

/**
 * 生成暂停提示消息
 */
export function generatePauseMessage(skillName: string, canResume: boolean): string {
    if (canResume) {
        return `已暂停「${skillName}」。您可以随时输入"继续"来恢复之前的进度。`
    }
    return `已结束「${skillName}」。`
}
