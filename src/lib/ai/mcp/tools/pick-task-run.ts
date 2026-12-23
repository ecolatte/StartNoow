import { PickupResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { PickTaskRunInputSchema } from '../schemas'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const pickTaskRunTool: StartNoowRuntimeMcpToolDefinition<
    typeof PickTaskRunInputSchema,
    typeof PickupResponseSchema
> = {
    name: 'pick_task_run',
    description: 'Acquire the active pickup lease for a specific StartNoow run attempt.',
    inputSchema: PickTaskRunInputSchema,
    outputSchema: PickupResponseSchema,
    async execute(input, context) {
        return context.client.pickTaskRun({
            ...input,
            workspaceId: input.workspaceId ?? context.workspaceId,
            contractVersion: input.contractVersion ?? context.contractVersion,
            pickupSource: input.pickupSource ?? context.pickupSource,
            client: input.client ?? context.pickupClient,
        })
    },
    summarize(output) {
        return `Picked up run ${output.runId} attempt ${output.attemptNo} with lease v${output.lease.pickupLeaseVersion}.`
    },
}
