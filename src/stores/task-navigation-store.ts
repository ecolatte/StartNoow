import { create } from 'zustand'

interface TaskNavigationState {
    // 当前任务列表的 ID 数组（按显示顺序）
    taskIds: string[]
    // 设置任务列表
    setTaskIds: (ids: string[]) => void
    // 获取上一个任务 ID
    getPrevTaskId: (currentId: string) => string | null
    // 获取下一个任务 ID
    getNextTaskId: (currentId: string) => string | null
    // 获取当前任务在列表中的位置信息
    getPosition: (currentId: string) => { current: number; total: number } | null
}

export const useTaskNavigationStore = create<TaskNavigationState>((set, get) => ({
    taskIds: [],

    setTaskIds: (ids) => set({ taskIds: ids }),

    getPrevTaskId: (currentId) => {
        const { taskIds } = get()
        const currentIndex = taskIds.indexOf(currentId)
        if (currentIndex <= 0) return null
        return taskIds[currentIndex - 1]
    },

    getNextTaskId: (currentId) => {
        const { taskIds } = get()
        const currentIndex = taskIds.indexOf(currentId)
        if (currentIndex === -1 || currentIndex >= taskIds.length - 1) return null
        return taskIds[currentIndex + 1]
    },

    getPosition: (currentId) => {
        const { taskIds } = get()
        const currentIndex = taskIds.indexOf(currentId)
        if (currentIndex === -1) return null
        return { current: currentIndex + 1, total: taskIds.length }
    },
}))
