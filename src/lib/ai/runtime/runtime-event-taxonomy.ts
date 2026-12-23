import { RuntimeRouteError } from './runtime-errors'
import type {
    NormalizedEventCategory,
    NormalizedEventProducerPolicy,
    NormalizedEventProjectionPolicy,
} from './types'

export interface RuntimeEventTaxonomyEntry {
    category: NormalizedEventCategory
    producerPolicy: NormalizedEventProducerPolicy
    projectionPolicy: NormalizedEventProjectionPolicy
}

const RUNTIME_EVENT_TAXONOMY: Record<string, RuntimeEventTaxonomyEntry> = {
    RUN_CREATED: { category: 'LIFECYCLE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    RUN_DISPATCHED: { category: 'LIFECYCLE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    RUN_PICKED_UP: { category: 'LIFECYCLE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    RUN_COMPLETED: { category: 'LIFECYCLE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    RUN_FAILED: { category: 'LIFECYCLE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    RUN_CANCELED: { category: 'LIFECYCLE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    STAGE_CHANGED: { category: 'STAGE', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    CONTEXT_PREPARED: { category: 'STAGE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'AUDIT_ONLY' },
    CONTEXT_COMPACTED: { category: 'STAGE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'AUDIT_ONLY' },
    COMPLETION_JUDGED: { category: 'STAGE', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    ACTION_REQUESTED: { category: 'EXECUTION_ACTIVITY', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    ACTION_ALLOWED: { category: 'EXECUTION_ACTIVITY', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'AUDIT_ONLY' },
    ACTION_BLOCKED: { category: 'EXECUTION_ACTIVITY', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    ACTION_COMPLETED: { category: 'EXECUTION_ACTIVITY', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    ACTION_FAILED: { category: 'EXECUTION_ACTIVITY', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    EXECUTION_PACKAGE_PREPARED: { category: 'CONTROL', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'AUDIT_ONLY' },
    SESSION_BOUND: { category: 'CONTROL', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    PREFLIGHT_REPORTED: { category: 'CONTROL', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    LEASE_ACQUIRED: { category: 'CONTROL', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    LEASE_RENEWED: { category: 'CONTROL', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'AUDIT_ONLY' },
    LEASE_EXPIRED: { category: 'CONTROL', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    BLOCKER_REPORTED: { category: 'CONTROL', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    APPROVAL_REQUIRED: { category: 'CONTROL', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    ARTIFACT_READY: { category: 'DELIVERY', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    SUMMARY_UPDATED: { category: 'DELIVERY', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    COMPLETION_SUBMITTED: { category: 'DELIVERY', producerPolicy: 'CLIENT_REPORTABLE', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
    DELIVERY_READY: { category: 'DELIVERY', producerPolicy: 'SERVER_ONLY', projectionPolicy: 'PROJECTOR_ELIGIBLE' },
}

const EVENT_CATEGORIES = new Set<NormalizedEventCategory>([
    'LIFECYCLE',
    'STAGE',
    'EXECUTION_ACTIVITY',
    'CONTROL',
    'DELIVERY',
])

const EVENT_PRODUCER_POLICIES = new Set<NormalizedEventProducerPolicy>(['SERVER_ONLY', 'CLIENT_REPORTABLE'])
const EVENT_PROJECTION_POLICIES = new Set<NormalizedEventProjectionPolicy>(['PROJECTOR_ELIGIBLE', 'AUDIT_ONLY'])

function isEventCategory(value: unknown): value is NormalizedEventCategory {
    return typeof value === 'string' && EVENT_CATEGORIES.has(value as NormalizedEventCategory)
}

function isProducerPolicy(value: unknown): value is NormalizedEventProducerPolicy {
    return typeof value === 'string' && EVENT_PRODUCER_POLICIES.has(value as NormalizedEventProducerPolicy)
}

function isProjectionPolicy(value: unknown): value is NormalizedEventProjectionPolicy {
    return typeof value === 'string' && EVENT_PROJECTION_POLICIES.has(value as NormalizedEventProjectionPolicy)
}

export function getRuntimeEventTaxonomy(type: string): RuntimeEventTaxonomyEntry | null {
    return RUNTIME_EVENT_TAXONOMY[type] ?? null
}

export function resolveRuntimeEventCategory(
    type: string,
    rawCategory?: unknown
): NormalizedEventCategory {
    return getRuntimeEventTaxonomy(type)?.category
        ?? (isEventCategory(rawCategory) ? rawCategory : 'EXECUTION_ACTIVITY')
}

export function resolveRuntimeEventProducerPolicy(
    type: string,
    rawPolicy?: unknown
): NormalizedEventProducerPolicy {
    return getRuntimeEventTaxonomy(type)?.producerPolicy
        ?? (isProducerPolicy(rawPolicy) ? rawPolicy : 'CLIENT_REPORTABLE')
}

export function resolveRuntimeEventProjectionPolicy(
    type: string,
    rawPolicy?: unknown
): NormalizedEventProjectionPolicy {
    return getRuntimeEventTaxonomy(type)?.projectionPolicy
        ?? (isProjectionPolicy(rawPolicy) ? rawPolicy : 'AUDIT_ONLY')
}

export function assertClientReportableEventTypes(events: Array<Record<string, unknown>>): void {
    for (const event of events) {
        const type = typeof event.type === 'string' ? event.type : null
        if (!type) {
            continue
        }

        const taxonomy = getRuntimeEventTaxonomy(type)
        if (taxonomy?.producerPolicy === 'SERVER_ONLY') {
            throw new RuntimeRouteError(400, `事件类型 ${type} 只能由服务端生成`)
        }
    }
}
