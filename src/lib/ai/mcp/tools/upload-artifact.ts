import { AttemptActionAckResponseSchema } from '@/lib/ai/runtime/payload-schemas'
import { UploadArtifactInputSchema } from '../schemas'
import {
    assertCachedBundleWriteGuardrails,
    summarizeArtifactUploadForLocalExecution,
    validateArtifactUploadAgainstGuardrails,
} from '../run-bundle-guardrails'
import type { StartNoowRuntimeMcpToolDefinition } from '../types'

export const uploadArtifactTool: StartNoowRuntimeMcpToolDefinition<
    typeof UploadArtifactInputSchema,
    typeof AttemptActionAckResponseSchema
> = {
    name: 'upload_artifact',
    description: 'Upload structured artifact records for the current StartNoow run attempt.',
    inputSchema: UploadArtifactInputSchema,
    outputSchema: AttemptActionAckResponseSchema,
    execute(input, context) {
        assertCachedBundleWriteGuardrails(context, input, 'upload_artifact')
        validateArtifactUploadAgainstGuardrails(input, context)
        return context.client.uploadArtifact(input)
    },
    summarize(output, input, context) {
        return summarizeArtifactUploadForLocalExecution(output, input, context)
    },
}
