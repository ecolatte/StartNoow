/**
 * Blueprint Schema - 项目蓝图 Zod Schema
 * 
 * 用于 AI 流式生成时的结构化输出验证
 */

import { z } from "zod"

// ============================================
// Blueprint Schema (Zod)
// ============================================

const SubtaskSchema = z.object({
    title: z.string().describe("子任务标题"),
})

const TaskSchema = z.object({
    title: z.string().describe("任务标题"),
    description: z.string().optional().describe("任务描述"),
    subtasks: z.array(SubtaskSchema).optional().describe("子任务列表"),
})

const PhaseSchema = z.object({
    title: z.string().describe("阶段名称"),
    description: z.string().optional().describe("阶段描述"),
    tasks: z.array(TaskSchema).describe("该阶段的任务列表"),
})

export const BlueprintSchema = z.object({
    phases: z.array(PhaseSchema).describe("项目阶段列表（WBS 工作分解结构）"),
})

export type BlueprintOutput = z.infer<typeof BlueprintSchema>

// 模板已移至 src/data/blueprint-templates.ts
// 可以通过 import { BLUEPRINT_TEMPLATES } from '@/data/blueprint-templates' 导入
