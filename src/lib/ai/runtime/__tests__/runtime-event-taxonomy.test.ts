import { describe, expect, it } from 'vitest'
import { RuntimeRouteError } from '../runtime-errors'
import {
    assertClientReportableEventTypes,
    getRuntimeEventTaxonomy,
    resolveRuntimeEventProjectionPolicy,
} from '../runtime-event-taxonomy'

describe('runtime-event-taxonomy', () => {
    it('rejects server-only event types on client event ingest', () => {
        expect(() => assertClientReportableEventTypes([
            {
                type: 'RUN_PICKED_UP',
            },
        ])).toThrowError(RuntimeRouteError)
    })

    it('defaults unknown event types to audit-only projection', () => {
        expect(resolveRuntimeEventProjectionPolicy('UNKNOWN_EVENT')).toBe('AUDIT_ONLY')
    })

    it('classifies runtime fact events with the expected projection policy', () => {
        expect(getRuntimeEventTaxonomy('EXECUTION_PACKAGE_PREPARED')).toEqual({
            category: 'CONTROL',
            producerPolicy: 'CLIENT_REPORTABLE',
            projectionPolicy: 'AUDIT_ONLY',
        })
        expect(getRuntimeEventTaxonomy('SESSION_BOUND')).toEqual({
            category: 'CONTROL',
            producerPolicy: 'CLIENT_REPORTABLE',
            projectionPolicy: 'PROJECTOR_ELIGIBLE',
        })
    })
})
