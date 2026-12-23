import { AttemptActionAckResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { ReportPreflightInputSchema } from '../schemas'
import {
    assertCachedBundleWriteGuardrails,
    summarizePreflightReportForLocalExecution,
    validatePreflightReportInput,
} from '../run-bundle-guardrails'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const reportPreflightTool: StartNoowRuntimeMcpToolDefinition<
    typeof ReportPreflightInputSchema,
    typeof AttemptActionAckResponseSchema
> = {
    name: 'report_preflight',
    description: 'Report structured preflight results before the local agent starts execution.',
    inputSchema: ReportPreflightInputSchema,
    outputSchema: AttemptActionAckResponseSchema,
    execute(input, context) {
        validatePreflightReportInput(input)
        assertCachedBundleWriteGuardrails(context, input, 'report_preflight')
        return context.client.reportPreflight(input)
    },
    summarize(output, input, context) {
        return summarizePreflightReportForLocalExecution(output, input, context)
    },
}
