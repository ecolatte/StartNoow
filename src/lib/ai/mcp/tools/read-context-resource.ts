import { ContextReadResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { ReadContextResourceInputSchema } from '../schemas'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const readContextResourceTool: StartNoowRuntimeMcpToolDefinition<
    typeof ReadContextResourceInputSchema,
    typeof ContextReadResponseSchema
> = {
    name: 'read_context_resource',
    description: 'Read a structured workspace context resource with summary or full content.',
    inputSchema: ReadContextResourceInputSchema,
    outputSchema: ContextReadResponseSchema,
    async execute(input, context) {
        return context.client.readContextResource({
            ...input,
            workspaceId: input.workspaceId ?? context.workspaceId,
        })
    },
    summarize(output) {
        return `Read ${output.resourceType} ${output.resourceId}: ${output.title}`
    },
}
