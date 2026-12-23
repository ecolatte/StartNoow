import { RunBundleResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import {
    rememberRunBundleForAttempt,
    summarizeRunBundleForLocalExecution,
    validateRunBundleForLocalExecution,
} from '../run-bundle-guardrails'
import { GetRunBundleInputSchema } from '../schemas'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const getRunBundleTool: StartNoowRuntimeMcpToolDefinition<
    typeof GetRunBundleInputSchema,
    typeof RunBundleResponseSchema
> = {
    name: 'get_run_bundle',
    description: 'Fetch the current StartNoow run bundle for a picked-up attempt.',
    inputSchema: GetRunBundleInputSchema,
    outputSchema: RunBundleResponseSchema,
    async execute(input, context) {
        const bundle = await context.client.getRunBundle(input)
        return rememberRunBundleForAttempt(context, validateRunBundleForLocalExecution(bundle))
    },
    summarize(output) {
        return summarizeRunBundleForLocalExecution(output)
    },
}
