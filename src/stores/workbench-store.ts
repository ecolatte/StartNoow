import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// ============================================
// Types
// ============================================

/**
 * View types supported by the workbench
 */
export type ViewType =
    | 'dashboard'
    | 'project'
    | 'doc'
    | 'enterprise-library'
    | 'clients'
    | 'new-project'
    | 'projects'
    | 'research_report'
    | 'risk_report'
    | 'notifications'
    | 'docs'
    | 'weekly-plan'

/**
 * Right panel content types for AI artifacts
 */
export type RightPanelContentType =
    | 'artifact'
    | 'helper'
    | 'doc_outline'
    | 'research_report'
    | 'risk_report'

/**
 * Right panel content configuration
 */
export interface RightPanelContent {
    type: RightPanelContentType
    artifactType?: string
    title?: string
    data?: Record<string, any>
}

// ============================================
// Store State & Actions
// ============================================

interface WorkbenchState {
    // Right Panel State (for Split View / Artifacts)
    isRightPanelOpen: boolean
    rightPanelContent: RightPanelContent | null
    rightPanelSize: number // percentage (0-100)

    // Right Panel Actions
    openRightPanel: (content: RightPanelContent) => void
    closeRightPanel: () => void
    toggleRightPanel: () => void
    setRightPanelSize: (size: number) => void

    // Legacy compatibility - openArtifact alias
    openArtifact: (type: string, data?: Record<string, any>, title?: string) => void
}

export const useWorkbenchStore = create<WorkbenchState>()(
    persist(
        (set, get) => ({
            // ============================================
            // Initial State
            // ============================================
            isRightPanelOpen: false,
            rightPanelContent: null,
            rightPanelSize: 40, // default 40% width

            // ============================================
            // Right Panel Actions
            // ============================================

            openRightPanel: (content) => {
                set({
                    rightPanelContent: content,
                    isRightPanelOpen: true,
                })
            },

            closeRightPanel: () => {
                set({
                    isRightPanelOpen: false,
                    // 保留 content，方便重新打开时恢复
                })
            },

            toggleRightPanel: () => {
                set((state) => ({
                    isRightPanelOpen: !state.isRightPanelOpen,
                }))
            },

            setRightPanelSize: (size) => {
                set({ rightPanelSize: Math.max(20, Math.min(80, size)) })
            },

            // Legacy compatibility for AI tools
            openArtifact: (type, data, title) => {
                set({
                    rightPanelContent: {
                        type: 'artifact',
                        artifactType: type,
                        title,
                        data,
                    },
                    isRightPanelOpen: true,
                })
            },
        }),
        {
            name: 'sme-workbench-storage-v2',
            partialize: (state) => ({
                rightPanelSize: state.rightPanelSize,
            }),
            version: 1,
        }
    )
)

// ============================================
// Helper Functions
// ============================================

/**
 * Generate URL params for common view types
 */
export function generateViewUrl(
    type: ViewType,
    data?: { id?: string; workspaceId?: string }
): string {
    const params = new URLSearchParams()
    params.set('view', type === 'dashboard' ? 'calendar' : type)

    if (data?.id) {
        params.set('id', data.id)
    } else if (data?.workspaceId) {
        params.set('id', data.workspaceId)
    }

    return `/dashboard?${params.toString()}`
}

/**
 * Get view type and ID from URL params
 */
export function parseViewUrl(searchParams: URLSearchParams): {
    view: ViewType
    id?: string
} {
    const viewParam = searchParams.get('view') || 'calendar'
    const id = searchParams.get('id') || undefined

    // Map 'calendar' back to 'dashboard' type
    const view = viewParam === 'calendar' ? 'dashboard' : viewParam as ViewType

    return { view, id }
}

// ============================================
// Legacy Tab Types (for compatibility during migration)
// Keep these types for components that still reference them
// ============================================

export interface Tab {
    id: string
    type: ViewType
    title: string
    icon?: string
    data?: Record<string, any>
    isDirty?: boolean
    isPinned?: boolean
    createdAt: number
}

/**
 * Create a tab configuration for common view types
 * @deprecated Use generateViewUrl instead for navigation
 */
export function createTab(
    type: ViewType,
    data: { id: string; title?: string; workspaceId?: string }
): Omit<Tab, 'createdAt'> {
    const id = data.id || 'default'
    const tabId = `${type}-${id}`

    let title = data.title || '未命名'
    let icon = 'FileText'

    switch (type) {
        case 'dashboard':
            title = '主页'
            icon = 'Home'
            break
        case 'project':
            icon = 'FolderKanban'
            break
        case 'doc':
            icon = 'FileText'
            break
        case 'enterprise-library':
            title = '企业资料库'
            icon = 'FileText'
            break
        case 'clients':
            title = '客户管理'
            icon = 'Building2'
            break
        case 'notifications':
            title = '通知'
            icon = 'Bell'
            break
        case 'docs':
            title = '文档'
            icon = 'FileText'
            break
        case 'weekly-plan':
            title = data.title || '周计划'
            icon = 'Calendar'
            break
    }

    return {
        id: tabId,
        type,
        title,
        icon,
        data: {
            ...data,
            // Normalize data fields for different view types
            docId: type === 'doc' ? id : undefined,
            projectId: type === 'project' ? id : undefined,
            workspaceId: data.workspaceId || id,
        },
    }
}
