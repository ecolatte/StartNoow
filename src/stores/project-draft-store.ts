import { create } from 'zustand'

// 项目草稿字段类型
export interface ProjectDraft {
    name: string
    description: string
    clientName: string
    startDate: string | null
}

// 可更新的字段名
export type ProjectDraftField = keyof ProjectDraft

interface ProjectDraftState {
    // 草稿数据
    draft: ProjectDraft

    // 是否正在创建中（AI 引导模式）
    isCreating: boolean

    // 最后更新的字段（用于高亮动画）
    lastUpdatedField: ProjectDraftField | null

    // Actions
    updateDraft: (field: ProjectDraftField, value: any) => void
    resetDraft: () => void
    setIsCreating: (value: boolean) => void
    clearLastUpdatedField: () => void
}

const initialDraft: ProjectDraft = {
    name: '',
    description: '',
    clientName: '',
    startDate: null,
}

export const useProjectDraftStore = create<ProjectDraftState>((set) => ({
    draft: { ...initialDraft },
    isCreating: false,
    lastUpdatedField: null,

    updateDraft: (field, value) => set((state) => ({
        draft: { ...state.draft, [field]: value },
        lastUpdatedField: field,
    })),

    resetDraft: () => set({
        draft: { ...initialDraft },
        isCreating: false,
        lastUpdatedField: null,
    }),

    setIsCreating: (value) => set({ isCreating: value }),

    clearLastUpdatedField: () => set({ lastUpdatedField: null }),
}))
