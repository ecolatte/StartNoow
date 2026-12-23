import { AttemptActionAckResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { SubmitCompletionInputSchema } from '../schemas'
import {
    assertCachedBundleWriteGuardrails,
    summarizeCompletionSubmissionForLocalExecution,
    validateCompletionSubmissionInput,
} from '../run-bundle-guardrails'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const submitCompletionTool: StartNoowRuntimeMcpToolDefinition<
    typeof SubmitCompletionInputSchema,
    typeof AttemptActionAckResponseSchema
> = {
    name: 'submit_completion',
    description: 'Submit the final completion judgment for the current StartNoow run attempt.',
    inputSchema: SubmitCompletionInputSchema,
    outputSchema: AttemptActionAckResponseSchema,
    execute(input, context) {
        assertCachedBundleWriteGuardrails(context, input, 'submit_completion')
        validateCompletionSubmissionInput(input)
        return context.client.submitCompletion(input)
    },
    summarize(output, input, context) {
        return summarizeCompletionSubmissionForLocalExecution(output, input, context)
    },
}
