import { AskHumanRequestListResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { ListOpenAskHumanRequestsInputSchema } from '../schemas'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const listOpenAskHumanRequestsTool: StartNoowRuntimeMcpToolDefinition<
    typeof ListOpenAskHumanRequestsInputSchema,
    typeof AskHumanRequestListResponseSchema
> = {
    name: 'list_open_ask_human_requests',
    description: 'List open Ask Human requests for a task or execution thread.',
    inputSchema: ListOpenAskHumanRequestsInputSchema,
    outputSchema: AskHumanRequestListResponseSchema,
    async execute(input, context) {
        return context.client.listOpenAskHumanRequests({
            workspaceId: input.workspaceId ?? context.workspaceId,
            taskId: input.taskId,
            executionThreadId: input.executionThreadId,
        })
    },
    summarize(output) {
        return output.items.length === 0
            ? 'No open Ask Human requests.'
            : `Found ${output.items.length} open Ask Human request(s).`
    },
}
