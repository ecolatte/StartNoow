import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { OperationScope, OperationScopeInput } from '@/lib/ai/operation-scope'
import type { ChatAgentIdentity } from '@/lib/ai/chat-agent-identity'

// AI 智能体角色类型
export type AgentType = 'personal' | 'legal' | 'project'

// 智能体配置
export const AGENT_CONFIG: Record<AgentType, { defaultName: string; icon: string; color: string }> = {
    personal: { defaultName: '我的助理', icon: '🤖', color: 'text-blue-500' },
    legal: { defaultName: '李律师', icon: '⚖️', color: 'text-purple-500' },
    project: { defaultName: '张经理', icon: '📋', color: 'text-orange-500' },
}

// AI 上下文类型
export type AiContextType = 'project' | 'doc' | 'client' | 'clients' | 'global' | 'planning'

// 短期记忆：活跃上下文类型
export interface ActiveContext {
    type: 'doc' | 'project' | 'client'
    id: string
    name: string
    updatedAt: number // 时间戳，用于判断是否过期
}

// AI 区域模型堆栈类型 (替代原先的单一模型选择)
export type RegionStack = 'CN' | 'GLOBAL'

export const REGION_OPTIONS = [
    {
        value: 'CN' as const,
        label: '中国标准版',
        icon: '🇨🇳',
        desc: '国内直连 · 低延迟 · 中文优化',
        models: {
            router: 'deepseek-v4-flash',
            reasoning: 'deepseek-v4-pro',
            vision: 'qwen-vl-max',
        },
        fallbacks: {
            router: ['qwen-turbo', 'qwen-max'],
            reasoning: ['qwen-max', 'deepseek-chat'],
            thinking: ['qwen-max-thinking', 'qwen-max'],
        },
    },
    {
        value: 'GLOBAL' as const,
        label: '全球旗舰版',
        icon: '🌍',
        desc: 'DeepSeek V4 · 多语言 · 长上下文',
        models: {
            router: 'deepseek-v4-flash',
            reasoning: 'deepseek-v4-pro',
            vision: 'qwen-vl-max',
        },
        fallbacks: {
            router: ['qwen-turbo', 'qwen-max'],
            reasoning: ['qwen-max', 'deepseek-chat'],
            thinking: ['qwen-max-thinking', 'qwen-max'],
        },
    },
]

// 保留旧类型定义以兼容现有代码 (逐步废弃)
/** @deprecated 请使用 RegionStack 替代 */
export type AiModelType = 'auto' | 'gpt-4o' | 'deepseek-v3' | 'qwen-max' | 'qwen-vl' | 'qwen-235b' | 'gemini-pro' | 'gemini-high'

/** @deprecated 请使用 REGION_OPTIONS 替代 */
export const AI_MODEL_OPTIONS = [
    { value: 'auto' as const, label: 'Auto Mode', icon: '⚡️', desc: '智能路由(默认Qwen3)' },
    { value: 'qwen-max' as const, label: 'Qwen3-Max', icon: '🐼', desc: '默认·中文+工具' },
    { value: 'qwen-vl' as const, label: 'Qwen3-VL', icon: '👁️', desc: '视觉理解' },
    { value: 'qwen-235b' as const, label: 'Qwen3-235B-A22B', icon: '🧠', desc: '超大推理' },
    { value: 'deepseek-v3' as const, label: 'Deepseek-V3', icon: '🧠', desc: '逻辑·代码' },
    { value: 'gemini-pro' as const, label: 'Gemini-2.0-Flash', icon: '🌟', desc: '超长上下文' },
    { value: 'gemini-high' as const, label: 'Gemini-3.0-Pro (High)', icon: '🧠', desc: '深度思考' },
    { value: 'gpt-4o' as const, label: 'GPT-4o', icon: '🤖', desc: '最强工具调用' },
]

const CHAT_PANEL_DEFAULT_WIDTH = 320
const CHAT_PANEL_PREVIOUS_DEFAULT_WIDTH = 360
const CHAT_PANEL_PREVIOUS_DEFAULT_WIDTH_TOLERANCE = 4

// ============================================
// 工作区上下文类型 (个人空间 vs 团队空间)
// ============================================

export type WorkspaceContext =
    | { type: 'PERSONAL'; workspaceId?: string; workspaceName?: string }
    | { type: 'TEAM'; workspaceId: string; workspaceName: string; role: string }

// 团队信息
export interface TeamInfo {
    id: string
    name: string
    role: string  // OWNER | ADMIN | MEMBER
    slug?: string
    avatar?: string  // 团队Logo URL
}

interface UIState {
    // ============================================
    // 工作区上下文 (个人空间 vs 团队空间)
    // ============================================
    currentContext: WorkspaceContext
    availableTeams: TeamInfo[]  // 用户可用的团队列表
    switchContext: (context: WorkspaceContext) => void
    setAvailableTeams: (teams: TeamInfo[]) => void
    updateCurrentWorkspaceName: (name: string) => void  // 更新当前工作空间名称

    // 便捷方法
    isPersonalSpace: () => boolean
    getCurrentWorkspaceId: () => string | null

    // AI Panel
    aiPanelOpen: boolean
    aiPanelWidth: number
    toggleAIPanel: () => void
    setAIPanelWidth: (width: number) => void

    // AI 消息推送（用于从其他组件发送消息到 AI 面板）
    pendingAiMessage: string | null
    pendingAiIdentity: ChatAgentIdentity | null
    pendingRequestedAgentId: string | null
    setPendingAiMessage: (message: string | null) => void
    setPendingAiIdentity: (identity: ChatAgentIdentity | null) => void
    setPendingRequestedAgentId: (agentId: string | null) => void
    triggerAiMessage: (
        message: string,
        identity?: ChatAgentIdentity | null,
        requestedAgentId?: string | null
    ) => void  // 打开面板并设置消息

    // AI Agent (智能体角色)
    activeAgent: AgentType
    agentNames: Record<AgentType, string>
    setActiveAgent: (agent: AgentType) => void
    setAgentName: (agent: AgentType, name: string) => void
    getAgentDisplayName: (agent: AgentType) => string

    // AI Context
    aiContext: AiContextType
    contextId: string | null
    contextData: Record<string, any> | null
    setAiContext: (context: AiContextType, id?: string | null, data?: Record<string, any> | null) => void

    // Unified Operation Scope
    operationScope: OperationScope | null
    setOperationScope: (scope: OperationScopeInput) => void
    clearOperationScope: () => void

    // AI Region Stack (新版区域模型选择)
    selectedRegion: RegionStack
    setSelectedRegion: (region: RegionStack) => void

    // AI Model (旧版，保持向后兼容)
    /** @deprecated 请使用 selectedRegion 替代 */
    selectedModel: AiModelType
    /** @deprecated 请使用 setSelectedRegion 替代 */
    setSelectedModel: (model: AiModelType) => void

    // Sidebar
    sidebarCollapsed: boolean
    toggleSidebar: () => void

    // Context Sidebar (Rail + Drawer 布局)
    contextSidebarOpen: boolean
    contextSidebarWidth: number
    toggleContextSidebar: () => void
    setContextSidebarWidth: (width: number) => void

    // 短期记忆：活跃上下文（@mention 或当前页面自动设置）
    activeContext: ActiveContext | null
    setActiveContext: (ctx: ActiveContext | null) => void
    clearActiveContext: () => void

    // Dashboard 选中的日期
    selectedDate: Date
    setSelectedDate: (date: Date) => void

    // Dashboard 项目筛选
    selectedProjectIds: string[]
    setSelectedProjectIds: (ids: string[]) => void
    toggleProjectFilter: (projectId: string) => void

    // Dashboard 面板显隐控制
    showDashboardTodo: boolean
    toggleDashboardTodo: () => void

    // Dashboard 双日视图
    isDualDayView: boolean
    toggleDualDayView: () => void

    // Dashboard 迷你日历显隐
    showDashboardCalendar: boolean
    toggleDashboardCalendar: () => void

    // Dashboard 列表视图
    isListView: boolean
    toggleListView: () => void

    // Dashboard 待分配任务数量
    inboxTaskCount: number
    setInboxTaskCount: (count: number) => void

    // Chat Panel (右侧对话面板)
    chatPanelOpen: boolean
    chatPanelSize: number // 默认宽度 320px，范围 280-720px
    toggleChatPanel: () => void
    openChatPanel: () => void
    closeChatPanel: () => void
    setChatPanelSize: (size: number) => void

    // 任务高亮（AI 创建任务后自动定位并高亮）
    highlightTaskId: string | null
    setHighlightTaskId: (taskId: string | null) => void
    clearHighlightTaskId: () => void

    // 展开父任务（AI 创建子任务后自动展开父任务）
    expandParentTaskId: string | null
    setExpandParentTaskId: (taskId: string | null) => void
    clearExpandParentTaskId: () => void

    // 页面 Tab 状态持久化（刷新后保持当前 Tab）
    pageTabStates: Record<string, string>
    setPageTab: (pageKey: string, tabValue: string) => void
    getPageTab: (pageKey: string, defaultValue: string) => string
}

export const useUIStore = create<UIState>()(
    persist(
        (set, get) => ({
            // ============================================
            // 工作区上下文 (个人空间 vs 团队空间)
            // ============================================
            currentContext: { type: 'PERSONAL' } as WorkspaceContext,
            availableTeams: [],
            switchContext: (context) => set({
                currentContext: context,
                // 切换上下文时重置项目筛选
                selectedProjectIds: [],
            }),
            setAvailableTeams: (teams) => set({ availableTeams: teams }),
            updateCurrentWorkspaceName: (name) => set((state) => {
                if (state.currentContext.type === 'TEAM') {
                    return {
                        currentContext: {
                            ...state.currentContext,
                            workspaceName: name,
                        }
                    }
                }
                if (state.currentContext.type === 'PERSONAL' && state.currentContext.workspaceName !== undefined) {
                    return {
                        currentContext: {
                            ...state.currentContext,
                            workspaceName: name,
                        }
                    }
                }
                return {}
            }),
            isPersonalSpace: () => get().currentContext.type === 'PERSONAL',
            getCurrentWorkspaceId: () => {
                const ctx = get().currentContext
                if (ctx.type === 'TEAM') return ctx.workspaceId
                if (ctx.type === 'PERSONAL' && ctx.workspaceId) return ctx.workspaceId
                return null
            },

            // AI Panel defaults
            aiPanelOpen: true,
            aiPanelWidth: 360,
            toggleAIPanel: () => set((state) => ({ aiPanelOpen: !state.aiPanelOpen })),
            setAIPanelWidth: (width) => set({ aiPanelWidth: width }),

            // AI 消息推送
            pendingAiMessage: null,
            pendingAiIdentity: null,
            pendingRequestedAgentId: null,
            setPendingAiMessage: (message) => set({ pendingAiMessage: message }),
            setPendingAiIdentity: (identity) => set({ pendingAiIdentity: identity }),
            setPendingRequestedAgentId: (agentId) => set({ pendingRequestedAgentId: agentId }),
            triggerAiMessage: (message, identity = null, requestedAgentId = null) => set({
                aiPanelOpen: true,
                chatPanelOpen: true,
                pendingAiMessage: message,
                pendingAiIdentity: identity,
                pendingRequestedAgentId: requestedAgentId,
            }),

            // AI Agent (智能体角色) defaults
            activeAgent: 'personal',
            agentNames: {
                personal: AGENT_CONFIG.personal.defaultName,
                legal: AGENT_CONFIG.legal.defaultName,
                project: AGENT_CONFIG.project.defaultName,
            },
            setActiveAgent: (agent) => set({ activeAgent: agent }),
            setAgentName: (agent, name) => set((state) => ({
                agentNames: { ...state.agentNames, [agent]: name }
            })),
            getAgentDisplayName: (agent) => {
                const state = get()
                return state.agentNames[agent] || AGENT_CONFIG[agent].defaultName
            },

            // AI Context defaults
            aiContext: 'global',
            contextId: null,
            contextData: null,
            setAiContext: (context, id = null, data = null) => set({
                aiContext: context,
                contextId: id,
                contextData: data,
            }),
            operationScope: null,
            setOperationScope: (scope) => set((state) => {
                const nextBase = JSON.stringify(scope)
                const currentBase = state.operationScope
                    ? JSON.stringify({
                        workspaceId: state.operationScope.workspaceId,
                        surface: state.operationScope.surface,
                        fullPath: state.operationScope.fullPath,
                        subView: state.operationScope.subView,
                        rootEntity: state.operationScope.rootEntity,
                        focusedEntity: state.operationScope.focusedEntity,
                        surfaceState: state.operationScope.surfaceState,
                    })
                    : null

                if (currentBase === nextBase && state.operationScope) {
                    return state
                }

                return {
                    operationScope: {
                        ...scope,
                        revision: Date.now(),
                    }
                }
            }),
            clearOperationScope: () => set({ operationScope: null }),

            // AI Region Stack defaults (新版)
            selectedRegion: 'CN',
            setSelectedRegion: (region) => set({ selectedRegion: region }),

            // AI Model defaults (旧版，保持向后兼容)
            selectedModel: 'auto',
            setSelectedModel: (model) => set({ selectedModel: model }),

            // Sidebar defaults
            sidebarCollapsed: false,
            toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

            // Context Sidebar defaults
            contextSidebarOpen: true,
            contextSidebarWidth: 200,
            toggleContextSidebar: () => set((state) => ({ contextSidebarOpen: !state.contextSidebarOpen })),
            setContextSidebarWidth: (width) => set({ contextSidebarWidth: width }),

            // 短期记忆：活跃上下文
            activeContext: null,
            setActiveContext: (ctx) => set({ activeContext: ctx ? { ...ctx, updatedAt: Date.now() } : null }),
            clearActiveContext: () => set({ activeContext: null }),

            // Dashboard 选中的日期
            selectedDate: new Date(),
            setSelectedDate: (date) => set({ selectedDate: date }),

            // Dashboard 项目筛选
            selectedProjectIds: [],
            setSelectedProjectIds: (ids) => set({ selectedProjectIds: ids }),
            toggleProjectFilter: (projectId) => set((state) => {
                const ids = state.selectedProjectIds
                if (ids.includes(projectId)) {
                    return { selectedProjectIds: ids.filter(id => id !== projectId) }
                }
                return { selectedProjectIds: [...ids, projectId] }
            }),

            // Dashboard 面板显隐控制
            showDashboardTodo: true,
            toggleDashboardTodo: () => set((state) => ({ showDashboardTodo: !state.showDashboardTodo })),

            // Dashboard 双日视图
            isDualDayView: false,
            toggleDualDayView: () => set((state) => ({ isDualDayView: !state.isDualDayView })),

            // Dashboard 迷你日历显隐
            showDashboardCalendar: false,
            toggleDashboardCalendar: () => set((state) => ({ showDashboardCalendar: !state.showDashboardCalendar })),

            // Dashboard 列表视图
            isListView: false,
            toggleListView: () => set((state) => ({ isListView: !state.isListView })),

            // Dashboard 待分配任务数量
            inboxTaskCount: 0,
            setInboxTaskCount: (count) => set({ inboxTaskCount: count }),

            // Chat Panel (右侧对话面板)
            chatPanelOpen: false,
            chatPanelSize: CHAT_PANEL_DEFAULT_WIDTH, // 默认宽度 320px，范围 280-720px
            toggleChatPanel: () => set((state) => ({ chatPanelOpen: !state.chatPanelOpen })),
            openChatPanel: () => set({ chatPanelOpen: true }),
            closeChatPanel: () => set({ chatPanelOpen: false }),
            setChatPanelSize: (size) => set({ chatPanelSize: Math.min(720, Math.max(280, size)) }),

            // 任务高亮（AI 创建任务后自动定位并高亮）
            highlightTaskId: null,
            setHighlightTaskId: (taskId) => set({ highlightTaskId: taskId }),
            clearHighlightTaskId: () => set({ highlightTaskId: null }),

            // 展开父任务（AI 创建子任务后自动展开父任务）
            expandParentTaskId: null,
            setExpandParentTaskId: (taskId) => set({ expandParentTaskId: taskId }),
            clearExpandParentTaskId: () => set({ expandParentTaskId: null }),

            // 页面 Tab 状态持久化（刷新后保持当前 Tab）
            pageTabStates: {},
            setPageTab: (pageKey, tabValue) => set((state) => ({
                pageTabStates: { ...state.pageTabStates, [pageKey]: tabValue }
            })),
            getPageTab: (pageKey, defaultValue) => {
                const state = get()
                return state.pageTabStates[pageKey] ?? defaultValue
            },
        }),
        {
            name: 'sme-ui-storage',
            version: 1,
            migrate: (persistedState) => {
                if (!persistedState || typeof persistedState !== 'object') {
                    return persistedState
                }

                const state = persistedState as Partial<UIState>
                const savedChatPanelSize = state.chatPanelSize
                const isPreviousDefault =
                    typeof savedChatPanelSize === 'number' &&
                    Math.abs(savedChatPanelSize - CHAT_PANEL_PREVIOUS_DEFAULT_WIDTH) <= CHAT_PANEL_PREVIOUS_DEFAULT_WIDTH_TOLERANCE

                if (!isPreviousDefault) {
                    return persistedState
                }

                return {
                    ...state,
                    chatPanelSize: CHAT_PANEL_DEFAULT_WIDTH,
                }
            },
            partialize: (state) => ({
                // 不持久化的状态:
                // - selectedDate, activeContext, activeAgent (每次进入系统默认使用 AI 助理)
                // - currentContext, availableTeams (工作空间数据应从后端获取，不缓存)
                aiPanelOpen: state.aiPanelOpen,
                aiPanelWidth: state.aiPanelWidth,
                // activeAgent 不再持久化，每次进入系统自动切换至默认智能体
                agentNames: state.agentNames,
                selectedRegion: state.selectedRegion,
                selectedModel: state.selectedModel,
                sidebarCollapsed: state.sidebarCollapsed,
                contextSidebarOpen: state.contextSidebarOpen,
                contextSidebarWidth: state.contextSidebarWidth,
                selectedProjectIds: state.selectedProjectIds,
                showDashboardTodo: state.showDashboardTodo,
                isDualDayView: state.isDualDayView,
                showDashboardCalendar: state.showDashboardCalendar,
                isListView: state.isListView,
                chatPanelOpen: state.chatPanelOpen,
                chatPanelSize: state.chatPanelSize,
                pageTabStates: state.pageTabStates,
            }),
        }
    )
)
