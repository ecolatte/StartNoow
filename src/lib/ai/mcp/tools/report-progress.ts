import { AttemptActionAckResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { ReportProgressInputSchema } from '../schemas'
import {
    assertCachedBundleWriteGuardrails,
    summarizeProgressReportForLocalExecution,
} from '../run-bundle-guardrails'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const reportProgressTool: StartNoowRuntimeMcpToolDefinition<
    typeof ReportProgressInputSchema,
    typeof AttemptActionAckResponseSchema
> = {
    name: 'report_progress',
    description: 'Append normalized runtime progress events for an active StartNoow attempt.',
    inputSchema: ReportProgressInputSchema,
    outputSchema: AttemptActionAckResponseSchema,
    execute(input, context) {
        assertCachedBundleWriteGuardrails(context, input, 'report_progress')
        return context.client.reportProgress(input)
    },
    summarize(output, input, context) {
        return summarizeProgressReportForLocalExecution(output, input, context)
    },
}
