import { z } from 'zod/v4'
import {
    LeaseReleaseRequestSchema,
    LeaseRenewRequestSchema,
    ProjectStatusSchema,
    PickupClientSchema,
    PickupRequestSchema,
    RunArtifactsRequestSchema,
    RunBlockerRequestSchema,
    RunCompletionRequestSchema,
    RunEventsRequestSchema,
    RunPreflightRequestSchema,
    WorkspaceProjectListResponseSchema,
    CreateAskHumanRequestSchema,
    AskHumanRequestSummarySchema,
    AskHumanRequestListQuerySchema,
    AskHumanRequestListResponseSchema,
    ContextReadRequestSchema,
    ContextReadResponseSchema,
    ContextSearchRequestSchema,
    ContextSearchResponseSchema,
} from '@/lib/ai/runtime/payload-schemas'

export const ListProjectsInputSchema = z.object({
    workspaceId: z.string().min(1).optional(),
    search: z.string().trim().min(1).optional(),
    status: ProjectStatusSchema.optional(),
    limit: z.number().int().positive().max(200).optional(),
    offset: z.number().int().nonnegative().optional(),
})

const AttemptTargetSchema = z.object({
    runId: z.string().min(1),
    attemptId: z.string().min(1),
})

export const ListAssignedTasksInputSchema = z.object({
    workspaceId: z.string().min(1).optional(),
})

export const PickTaskRunInputSchema = AttemptTargetSchema.extend({
    workspaceId: z.string().min(1).optional(),
    contractVersion: z.string().min(1).optional(),
    idempotencyKey: z.string().min(1),
    pickupSource: z.string().min(1).optional(),
    client: PickupClientSchema.optional(),
    clientCapabilities: PickupRequestSchema.shape.clientCapabilities,
})

export const GetRunBundleInputSchema = AttemptTargetSchema

export const RenewLeaseInputSchema = AttemptTargetSchema.extend({
    ...LeaseRenewRequestSchema.shape,
})

export const ReleaseLeaseInputSchema = AttemptTargetSchema.extend({
    ...LeaseReleaseRequestSchema.shape,
})

export const ReportPreflightInputSchema = AttemptTargetSchema.extend({
    ...RunPreflightRequestSchema.shape,
})

export const ReportProgressInputSchema = AttemptTargetSchema.extend({
    ...RunEventsRequestSchema.shape,
})

export const ReportBlockerInputSchema = AttemptTargetSchema.extend({
    ...RunBlockerRequestSchema.shape,
})

export const UploadArtifactInputSchema = AttemptTargetSchema.extend({
    ...RunArtifactsRequestSchema.shape,
})

export const SubmitCompletionInputSchema = AttemptTargetSchema.extend({
    ...RunCompletionRequestSchema.shape,
})

export const CreateAskHumanRequestInputSchema = CreateAskHumanRequestSchema.extend({
    workspaceId: z.string().min(1).optional(),
})

export const ListOpenAskHumanRequestsInputSchema = AskHumanRequestListQuerySchema.extend({
    workspaceId: z.string().min(1).optional(),
})

export const ReadContextResourceInputSchema = ContextReadRequestSchema.extend({
    workspaceId: z.string().min(1).optional(),
})

export const SearchContextResourcesInputSchema = ContextSearchRequestSchema.extend({
    workspaceId: z.string().min(1).optional(),
})

export const ListProjectsOutputSchema = WorkspaceProjectListResponseSchema
export const CreateAskHumanRequestOutputSchema = AskHumanRequestSummarySchema
export const ListOpenAskHumanRequestsOutputSchema = AskHumanRequestListResponseSchema
export const ReadContextResourceOutputSchema = ContextReadResponseSchema
export const SearchContextResourcesOutputSchema = ContextSearchResponseSchema

export type ListProjectsInput = z.infer<typeof ListProjectsInputSchema>
export type ListAssignedTasksInput = z.infer<typeof ListAssignedTasksInputSchema>
export type PickTaskRunInput = z.infer<typeof PickTaskRunInputSchema>
export type GetRunBundleInput = z.infer<typeof GetRunBundleInputSchema>
export type RenewLeaseInput = z.infer<typeof RenewLeaseInputSchema>
export type ReleaseLeaseInput = z.infer<typeof ReleaseLeaseInputSchema>
export type ReportPreflightInput = z.infer<typeof ReportPreflightInputSchema>
export type ReportProgressInput = z.infer<typeof ReportProgressInputSchema>
export type ReportBlockerInput = z.infer<typeof ReportBlockerInputSchema>
export type UploadArtifactInput = z.infer<typeof UploadArtifactInputSchema>
export type SubmitCompletionInput = z.infer<typeof SubmitCompletionInputSchema>
export type CreateAskHumanRequestInput = z.infer<typeof CreateAskHumanRequestInputSchema>
export type ListOpenAskHumanRequestsInput = z.infer<typeof ListOpenAskHumanRequestsInputSchema>
export type ReadContextResourceInput = z.infer<typeof ReadContextResourceInputSchema>
export type SearchContextResourcesInput = z.infer<typeof SearchContextResourcesInputSchema>
