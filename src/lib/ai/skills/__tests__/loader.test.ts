import { describe, expect, it } from 'vitest'
import path from 'path'
import { buildSkillContext } from '../../skill-context-builder'
import { getSkillById, loadAllSkills, loadSkillPackageFromDirectory } from '../loader'

describe('Skill Loader', () => {
    it('resolves hyphen and underscore skill id aliases', () => {
        loadAllSkills(true)

        const cycleByHyphen = getSkillById('cycle-planner')
        const cycleByUnderscore = getSkillById('cycle_planner')
        const financeByHyphen = getSkillById('finance-analyst')
        const deepResearchByHyphen = getSkillById('deep-researcher')
        const contractByHyphen = getSkillById('contract-reviewer')

        expect(cycleByHyphen?.filePath).toBe(cycleByUnderscore?.filePath)
        expect(cycleByUnderscore?.metadata.name).toBe('cycle-planner')
        expect(cycleByUnderscore?.metadata.modelRole).toBe('reasoning')
        expect(financeByHyphen).toBeNull()
        expect(deepResearchByHyphen?.metadata.name).toBe('deep_researcher')
        expect(contractByHyphen?.metadata.name).toBe('contract_reviewer')
    })

    it('builds cycle planner context from either alias', () => {
        const cycleContext = buildSkillContext('cycle_planner')

        expect(cycleContext?.skillId).toBe('cycle_planner')
        expect(cycleContext?.skill.id).toBe('cycle-planner')
        expect(cycleContext?.modelName).toBeTruthy()
        expect(cycleContext?.tools).toContain('createTask')
    })

    it('merges portable SKILL.md metadata with optional startnoow.json runtime config', () => {
        const skill = loadSkillPackageFromDirectory(
            path.join(process.cwd(), 'src/lib/ai/skills/__tests__/fixtures/test-portable-skill'),
            'test-portable-skill'
        )

        expect(skill?.metadata.name).toBe('test-portable-skill')
        expect(skill?.metadata.displayName).toBe('Test Portable Skill')
        expect(skill?.metadata.tools).toEqual(['readTask', 'createTask'])
        expect(skill?.metadata.mode).toBe('instruction')
        expect(skill?.metadata.modelRole).toBe('reasoning')
        expect(skill?.metadata.ui?.component).toBe('TestSkillCard')
        expect(skill?.metadata.parameters.goal.required).toBe(true)
        expect(skill?.startnoowConfig?.category).toBe('test')
    })
})
