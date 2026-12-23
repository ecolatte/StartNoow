import { WorkspaceProjectListResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { ListProjectsInputSchema } from '../schemas'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const listProjectsTool: StartNoowRuntimeMcpToolDefinition<
    typeof ListProjectsInputSchema,
    typeof WorkspaceProjectListResponseSchema
> = {
    name: 'list_projects',
    description: 'List visible StartNoow projects in the current workspace, with optional search and status filters.',
    inputSchema: ListProjectsInputSchema,
    outputSchema: WorkspaceProjectListResponseSchema,
    async execute(input, context) {
        return context.client.listProjects({
            workspaceId: input.workspaceId ?? context.workspaceId,
            search: input.search,
            status: input.status,
            limit: input.limit,
            offset: input.offset,
        })
    },
    summarize(output) {
        return output.items.length === 0
            ? 'No projects matched the current workspace filters.'
            : `Found ${output.items.length} project(s) in the current workspace.`
    },
}
