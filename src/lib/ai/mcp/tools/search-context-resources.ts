import { ContextSearchResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { SearchContextResourcesInputSchema } from '../schemas'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const searchContextResourcesTool: StartNoowRuntimeMcpToolDefinition<
    typeof SearchContextResourcesInputSchema,
    typeof ContextSearchResponseSchema
> = {
    name: 'search_context_resources',
    description: 'Search workspace context resources for relevant execution context.',
    inputSchema: SearchContextResourcesInputSchema,
    outputSchema: ContextSearchResponseSchema,
    async execute(input, context) {
        return context.client.searchContextResources({
            ...input,
            workspaceId: input.workspaceId ?? context.workspaceId,
        })
    },
    summarize(output) {
        return output.items.length === 0
            ? 'No matching context resources.'
            : `Found ${output.items.length} matching context resource(s).`
    },
}
