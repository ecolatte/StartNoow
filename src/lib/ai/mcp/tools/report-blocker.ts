import { AttemptActionAckResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { ReportBlockerInputSchema } from '../schemas'
import {
    assertCachedBundleWriteGuardrails,
    summarizeBlockerReportForLocalExecution,
} from '../run-bundle-guardrails'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const reportBlockerTool: StartNoowRuntimeMcpToolDefinition<
    typeof ReportBlockerInputSchema,
    typeof AttemptActionAckResponseSchema
> = {
    name: 'report_blocker',
    description: 'Report a structured blocker for the current StartNoow run attempt.',
    inputSchema: ReportBlockerInputSchema,
    outputSchema: AttemptActionAckResponseSchema,
    execute(input, context) {
        assertCachedBundleWriteGuardrails(context, input, 'report_blocker')
        return context.client.reportBlocker(input)
    },
    summarize(output, input, context) {
        return summarizeBlockerReportForLocalExecution(output, input, context)
    },
}
