import { AskHumanRequestSummarySchema } from '@/lib/ai/runtime/payload-schemas'
import { CreateAskHumanRequestInputSchema } from '../schemas'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const createAskHumanRequestTool: StartNoowRuntimeMcpToolDefinition<
    typeof CreateAskHumanRequestInputSchema,
    typeof AskHumanRequestSummarySchema
> = {
    name: 'create_ask_human_request',
    description: 'Create a structured Ask Human request for the current task or run.',
    inputSchema: CreateAskHumanRequestInputSchema,
    outputSchema: AskHumanRequestSummarySchema,
    async execute(input, context) {
        return context.client.createAskHumanRequest({
            ...input,
            workspaceId: input.workspaceId ?? context.workspaceId,
        })
    },
    summarize(output) {
        return `Created Ask Human request ${output.id} for task ${output.taskId}.`
    },
}
