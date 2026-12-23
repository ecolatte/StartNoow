import { PendingLocalRunsResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { ListAssignedTasksInputSchema } from '../schemas'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const listAssignedTasksTool: StartNoowRuntimeMcpToolDefinition<
    typeof ListAssignedTasksInputSchema,
    typeof PendingLocalRunsResponseSchema
> = {
    name: 'list_assigned_tasks',
    description: 'List pending StartNoow task runs that are waiting for local pickup.',
    inputSchema: ListAssignedTasksInputSchema,
    outputSchema: PendingLocalRunsResponseSchema,
    async execute(input, context) {
        return context.client.listAssignedTasks({
            workspaceId: input.workspaceId ?? context.workspaceId,
        })
    },
    summarize(output) {
        return output.items.length === 0
            ? 'No assigned task runs are waiting for local pickup.'
            : `Found ${output.items.length} assigned task run(s) waiting for local pickup.`
    },
}
