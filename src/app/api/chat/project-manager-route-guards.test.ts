import { describe, expect, it } from 'vitest'

import {
    buildEmptyResponseFallback,
    filterPlanningOnboardingTools,
    filterPrematureProjectBlueprintApplyTool,
    hasExplicitProjectBlueprintApplyIntent,
    hasExecutionPlanTools,
    shouldForceProjectManagerForPlanningSession,
} from './project-manager-route-guards'

describe('project-manager chat route guards', () => {
    it('keeps blueprint tools while filtering destructive tools during planning onboarding', () => {
        const tools = {
            openBlueprint: {},
            generateProjectPlan: {},
            updateBlueprintStructure: {},
            createTask: {},
            batchManageTasks: {},
            manageProjectPhases: {},
            applyProjectBlueprint: {},
            queryTasks: {},
        }

        const filtered = filterPlanningOnboardingTools(tools, true)

        expect(filtered).toHaveProperty('openBlueprint')
        expect(filtered).toHaveProperty('generateProjectPlan')
        expect(filtered).toHaveProperty('updateBlueprintStructure')
        expect(filtered).toHaveProperty('queryTasks')
        expect(filtered).not.toHaveProperty('createTask')
        expect(filtered).not.toHaveProperty('batchManageTasks')
        expect(filtered).not.toHaveProperty('manageProjectPhases')
        expect(filtered).not.toHaveProperty('applyProjectBlueprint')
    })

    it('treats sub-agent project-manager tools as tool mode for thinking disablement', () => {
        expect(hasExecutionPlanTools({
            executionPlanSubAgentTools: ['openBlueprint', 'generateProjectPlan'],
        })).toBe(true)

        expect(hasExecutionPlanTools({
            activeSkillTools: [],
            executionPlanSkillTools: [],
            executionPlanSubAgentTools: [],
        })).toBe(false)
    })

    it('does not present missing server-side blueprint apply results as successful completion', () => {
        expect(buildEmptyResponseFallback({
            toolCallLogs: [
                {
                    toolName: 'applyProjectBlueprint',
                },
            ],
        })).toContain('项目蓝图未能写入')
    })

    it('treats client-side blueprint UI tools as handled by the planning workspace', () => {
        expect(buildEmptyResponseFallback({
            toolCallLogs: [
                { toolName: 'updateBlueprintPhase' },
                { toolName: 'updateBlueprintTask' },
            ],
        })).toContain('项目蓝图已更新')
    })

    it('reports failed tool results before generic fallbacks', () => {
        expect(buildEmptyResponseFallback({
            toolCallLogs: [
                {
                    toolName: 'generateProjectPlan',
                    result: {
                        success: false,
                        message: '项目蓝图缺少阶段结构',
                    },
                },
            ],
        })).toBe('执行「generateProjectPlan」时失败：项目蓝图缺少阶段结构')
    })

    it('forces project-manager routing for active planning continuation messages', () => {
        expect(shouldForceProjectManagerForPlanningSession({
            planningSession: { status: 'READY_TO_APPLY' },
            userMessage: '<active_context type="project" id="project_1" name="当前项目" />\n\n写入项目',
        })).toBe(true)

        expect(shouldForceProjectManagerForPlanningSession({
            planningSession: { status: 'ACTIVE' },
            userMessage: '调整第二阶段任务时间',
        })).toBe(true)
    })

    it('does not force project-manager for unrelated messages or completed sessions', () => {
        expect(shouldForceProjectManagerForPlanningSession({
            planningSession: { status: 'READY_TO_APPLY' },
            userMessage: '帮我查一下客户资料',
        })).toBe(false)

        expect(shouldForceProjectManagerForPlanningSession({
            planningSession: { status: 'APPLIED' },
            userMessage: '写入项目',
        })).toBe(false)
    })

    it('hides applyProjectBlueprint until the user explicitly asks to apply the blueprint', () => {
        const tools = {
            generateProjectPlan: {},
            updateBlueprintTask: {},
            applyProjectBlueprint: {},
        }

        expect(filterPrematureProjectBlueprintApplyTool(
            tools,
            '<active_context type="project" id="project_1" name="当前项目" />\n\n继续调整第二阶段时间'
        )).not.toHaveProperty('applyProjectBlueprint')

        expect(filterPrematureProjectBlueprintApplyTool(
            tools,
            '把刚才的规划写入项目'
        )).toHaveProperty('applyProjectBlueprint')
    })

    it('detects explicit blueprint apply intent without treating ordinary confirmation as apply', () => {
        expect(hasExplicitProjectBlueprintApplyIntent('可以，继续优化这个蓝图')).toBe(false)
        expect(hasExplicitProjectBlueprintApplyIntent('确认，把这个蓝图写入项目')).toBe(true)
        expect(hasExplicitProjectBlueprintApplyIntent('按当前规划创建项目')).toBe(true)
    })
})
