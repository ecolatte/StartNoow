import { describe, expect, it } from 'vitest'
import {
    buildPlanningBlueprintFromInfoToolArgs,
    buildPlanningBlueprintFromStructureToolArgs,
    extractPlanningBlueprintFromToolPayload,
    normalizePlanningToolArgs,
    shouldApplyPlanningBlueprintUpdate,
} from './planning-blueprint-tool-sync'
import type { PlanningBlueprint } from '@/stores/planning-session-store'

const oldBlueprint: PlanningBlueprint = {
    name: 'OPC社群网站研发项目',
    phases: [
        {
            title: '需求分析',
            tasks: [
                {
                    title: '确认需求范围',
                    dueDate: '2026-05-06',
                },
            ],
        },
    ],
}

const fullPhases = [
    {
        title: '需求分析',
        tasks: [
            { title: '确认需求范围', dueDate: '2026-05-06' },
        ],
    },
    {
        title: '开发阶段',
        tasks: [
            { title: '开发核心功能', dueDate: '2026-05-20' },
            { title: '集成Vibe Coding工具', dueDate: '2026-05-25' },
        ],
    },
    {
        title: '测试阶段',
        tasks: [
            { title: '功能测试', dueDate: '2026-05-30' },
            { title: '性能优化', dueDate: '2026-06-01' },
        ],
    },
]

describe('planning-blueprint-tool-sync', () => {
    it('normalizes stringified tool arguments', () => {
        const args = normalizePlanningToolArgs(JSON.stringify({
            blueprint: {
                name: '字符串蓝图',
                phases: fullPhases,
            },
        }))

        expect(args?.blueprint).toMatchObject({
            name: '字符串蓝图',
        })
    })

    it('uses explicit phases over a stale blueprint argument for structure updates', () => {
        const blueprint = buildPlanningBlueprintFromStructureToolArgs({
            blueprint: oldBlueprint,
            phases: fullPhases,
        }, oldBlueprint)

        expect(blueprint?.phases).toHaveLength(3)
        expect(blueprint?.phases?.[1]?.tasks).toHaveLength(2)
        expect(blueprint?.phases?.[2]?.tasks?.[1]?.title).toBe('性能优化')
    })

    it('merges project info updates into the explicit blueprint without losing phases', () => {
        const blueprint = buildPlanningBlueprintFromInfoToolArgs({
            blueprint: {
                ...oldBlueprint,
                phases: fullPhases,
            },
            updates: {
                summary: '完整规划',
                endDate: '2026-06-06',
            },
        }, oldBlueprint)

        expect(blueprint?.summary).toBe('完整规划')
        expect(blueprint?.endDate).toBe('2026-06-06')
        expect(blueprint?.phases).toHaveLength(3)
    })

    it('extracts project blueprints from artifact payloads', () => {
        const blueprint = extractPlanningBlueprintFromToolPayload({
            type: 'project_blueprint',
            data: {
                name: 'Artifact 蓝图',
                phases: fullPhases,
            },
        }, null)

        expect(blueprint?.name).toBe('Artifact 蓝图')
        expect(blueprint?.phases).toHaveLength(3)
    })

    it('does not allow an empty blueprint to replace an existing useful blueprint', () => {
        expect(shouldApplyPlanningBlueprintUpdate({
            name: '空蓝图',
            phases: [],
        }, {
            ...oldBlueprint,
            phases: fullPhases,
        })).toBe(false)
    })

    it('allows a complete blueprint update', () => {
        expect(shouldApplyPlanningBlueprintUpdate({
            name: '完整蓝图',
            phases: fullPhases,
        }, oldBlueprint)).toBe(true)
    })
})
