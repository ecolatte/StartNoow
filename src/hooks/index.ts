export { useIsMobile } from './use-mobile'
export { useDebounce, useDebouncedCallback } from './use-debounce'
export { useAutoSave, type SaveStatus } from './use-auto-save'
export { useThinkingStream, useParseMessages, type ThinkingStreamResult } from './use-thinking-stream'

// Sidebar 相关 hooks
export { useInlineRename, type UseInlineRenameOptions, type UseInlineRenameReturn } from './use-inline-rename'
export { useDeleteConfirm, type UseDeleteConfirmOptions, type UseDeleteConfirmReturn } from './use-delete-confirm'
export { useDropTarget, type UseDropTargetOptions, type UseDropTargetReturn } from './use-drop-target'
export { useLocalStorageSet, useLocalStorageBoolean, useLocalStorage } from './use-local-storage'

// Project data hooks (SWR-based)
export {
    useProjectStructure,
    useProjectTaskStats,
    useProjectTasks,
    preloadProjectData,
    setProjectInitialData,
    revalidateProjectData,
    updateProjectCache,
    updateTaskStatsCache,
    projectKeys,
    type ProjectBasicData,
    type ProjectPhase,
    type ProjectStructure,
    type TaskStats,
} from './use-project-data'
