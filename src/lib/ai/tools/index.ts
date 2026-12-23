/**
 * Tools Module
 * 工具系统 - 统一入口
 */

// Types
export * from './types'

// Tool Adapter
export { adaptToolDefinition, adaptToolDefinitions } from './tool-adapter'

// Atomic Tools - Task
export {
  previewAiEngineeringTaskProposal,
  confirmAiEngineeringTaskProposal,
  createTask,
  updateTask,
  updateTaskSchedule,
  previewTaskScheduleShift,
  applyTaskScheduleShift,
  deleteTask,
  queryTasks,
  getTaskDetail,
  batchManageTasks,
  taskTools,
} from './atomic/task-tools'

// Atomic Tools - Project
export {
  createProject,
  updateProject,
  deleteProject,
  queryProjects,
  getProjectDetail,
  openBlueprint,
  generateProjectPlan,
  updateProjectBlueprint,
  updateBlueprintStructure,
  updateBlueprintPhase,
  updateBlueprintTask,
  updateBlueprintSubtask,
  addBlueprintPhase,
  addBlueprintTask,
  addBlueprintSubtask,
  moveBlueprintTask,
  deleteBlueprintPhase,
  deleteBlueprintTask,
  deleteBlueprintSubtask,
  closeBlueprint,
  applyProjectBlueprint,
  manageProjectPhases,
  manageProjectUpdates,
  projectTools,
} from './atomic/project-tools'



// Atomic Tools - Document
export {
  createDocument,
  queryDocuments,
  getDocumentDetail,
  readDocumentContent,
  deleteDocument,
  documentTools,
} from './atomic/document-tools'


// Atomic Tools - Search
export {
  webSearch,
  searchTools,
} from './atomic/search-tools'

// Atomic Tools - Scheduling
export {
  scheduleTask,
  // skillDailyScheduler - DEPRECATED: 使用 Prompt 扩展模式
  getSchedulingPreferences,
  updateSchedulingPreferences,
  schedulingTools,
} from './atomic/scheduling-tools'

// Atomic Tools - Undo
export {
  listUndoableOperationsTool,
  previewUndoOperationTool,
  undoLastOperationTool,
  undoTools,
} from './atomic/undo-tools'

// ============================================
// Tool Registry
// ============================================

import type { ToolDefinition, ToolExecutionContext } from './types'
import { adaptToolDefinitions } from './tool-adapter'
import { taskTools } from './atomic/task-tools'
import { projectTools } from './atomic/project-tools'

import { documentTools } from './atomic/document-tools'
import { searchTools } from './atomic/search-tools'
import { schedulingTools } from './atomic/scheduling-tools'
import { undoTools } from './atomic/undo-tools'

/**
 * 所有原子工具定义
 */
export const allAtomicTools: ToolDefinition[] = [
  ...taskTools,
  ...projectTools,

  ...documentTools,
  ...searchTools,
  ...schedulingTools,
  ...undoTools,
]

/**
 * 工具名称到定义的映射
 */
export const toolRegistry: Map<string, ToolDefinition> = new Map(
  allAtomicTools.map(tool => [tool.name, tool])
)

/**
 * 获取工具定义
 */
export function getToolDefinition(name: string): ToolDefinition | undefined {
  return toolRegistry.get(name)
}

/**
 * 获取多个工具定义
 */
export function getToolDefinitions(names: string[]): ToolDefinition[] {
  return names
    .map(name => toolRegistry.get(name))
    .filter((tool): tool is ToolDefinition => tool !== undefined)
}

/**
 * 获取所有工具名称
 */
export function getAllToolNames(): string[] {
  return Array.from(toolRegistry.keys())
}

/**
 * 根据工具名称列表获取 AI SDK 兼容的工具集
 */
export function getAdaptedTools(
  toolNames: string[],
  context: ToolExecutionContext
): Record<string, ReturnType<typeof adaptToolDefinitions>[string]> {
  const toolDefs = getToolDefinitions(toolNames)
  return adaptToolDefinitions(toolDefs, context)
}

/**
 * 获取所有 AI SDK 兼容的工具集
 */
export function getAllAdaptedTools(
  context: ToolExecutionContext
): Record<string, ReturnType<typeof adaptToolDefinitions>[string]> {
  return adaptToolDefinitions(allAtomicTools, context)
}
