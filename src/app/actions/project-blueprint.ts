'use server'

import { auth } from '@/auth'
import {
    createFullProject,
    updateFullProject,
    type BlueprintInput,
    type FullProjectResult,
} from './project'

export async function applyPlanningBlueprint(input: {
    workspaceId: string
    projectId?: string | null
    mode: 'create_new' | 'update_existing'
    blueprint: BlueprintInput
}): Promise<FullProjectResult> {
    const session = await auth()
    if (!session?.user?.id) {
        return {
            success: false,
            message: '请先登录',
        }
    }

    if (input.mode === 'update_existing') {
        if (!input.projectId) {
            return {
                success: false,
                message: '缺少项目 ID，无法更新项目结构',
            }
        }

        return updateFullProject(input.projectId, input.blueprint, session.user.id)
    }

    return createFullProject(input.blueprint, input.workspaceId, session.user.id)
}
