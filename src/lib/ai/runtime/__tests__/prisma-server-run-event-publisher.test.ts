import { describe, expect, it, vi } from 'vitest'
import { PrismaServerRunEventPublisher } from '../prisma-server-run-event-publisher'

describe('PrismaServerRunEventPublisher', () => {
    it('publishes pickup events as a single server batch', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_pickup',
            noop: false,
            replayed: true,
        })
        const publisher = new PrismaServerRunEventPublisher(
            {} as never,
            {
                persist,
            } as never
        )

        await publisher.publishRunPickedUp({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 3,
            pickupSource: 'claude-code',
            clientId: 'client_1',
            clientVersion: '1.0.0',
            occurredAt: new Date('2026-04-16T06:00:00.000Z'),
        })

        expect(persist).toHaveBeenCalledWith(
            expect.objectContaining({
                batchId: 'srv:pickup:attempt_1:3',
                source: 'runtime-server',
                events: expect.arrayContaining([
                    expect.objectContaining({
                        type: 'RUN_PICKED_UP',
                    }),
                    expect.objectContaining({
                        type: 'LEASE_ACQUIRED',
                    }),
                ]),
            })
        )
    })

    it('publishes lease renewal as an audit-only server batch', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_renew',
            noop: false,
            replayed: true,
        })
        const publisher = new PrismaServerRunEventPublisher(
            {} as never,
            {
                persist,
            } as never
        )

        await publisher.publishLeaseRenewed({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            pickupLeaseVersion: 4,
            attemptStatus: 'RUNNING',
            leaseExpiresAt: new Date('2026-04-16T06:20:00.000Z'),
            occurredAt: new Date('2026-04-16T06:10:00.000Z'),
        })

        expect(persist).toHaveBeenCalledWith(
            expect.objectContaining({
                batchId: 'srv:lease-renewed:attempt_1:4',
                source: 'runtime-server',
                events: [
                    expect.objectContaining({
                        type: 'LEASE_RENEWED',
                        projectionPolicy: 'AUDIT_ONLY',
                        payload: expect.objectContaining({
                            attemptStatus: 'RUNNING',
                            pickupLeaseVersion: 4,
                        }),
                    }),
                ],
            })
        )
    })

    it('publishes completion judged with derived completion stage', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_completion',
            noop: false,
            replayed: true,
        })
        const publisher = new PrismaServerRunEventPublisher(
            {} as never,
            {
                persist,
            } as never
        )

        await publisher.publishCompletionJudged({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            attemptStatus: 'COMPLETED',
            summary: 'Delivered and verified',
            occurredAt: new Date('2026-04-16T06:05:00.000Z'),
        })

        expect(persist).toHaveBeenCalledWith(
            expect.objectContaining({
                batchId: 'srv:completion-judged:attempt_1',
                events: [
                    expect.objectContaining({
                        type: 'COMPLETION_JUDGED',
                        stage: 'COMPLETED',
                        payload: expect.objectContaining({
                            decision: 'DONE',
                            outcomeStatus: 'COMPLETED',
                            attemptStatus: 'COMPLETED',
                        }),
                    }),
                ],
            })
        )
    })

    it('publishes delivery-ready as a projector-eligible server batch', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_delivery_ready',
            noop: false,
            replayed: true,
        })
        const publisher = new PrismaServerRunEventPublisher(
            {} as never,
            {
                persist,
            } as never
        )

        await publisher.publishDeliveryReady({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            summary: 'Delivered and waiting for review',
            decision: 'DONE',
            outcomeStatus: 'PENDING_REVIEW',
            occurredAt: new Date('2026-04-16T06:04:30.000Z'),
        })

        expect(persist).toHaveBeenCalledWith(
            expect.objectContaining({
                batchId: 'srv:delivery-ready:attempt_1',
                source: 'runtime-server',
                events: [
                    expect.objectContaining({
                        eventId: 'srv_evt:attempt_1:delivery_ready:1',
                        type: 'DELIVERY_READY',
                        stage: 'DELIVERING',
                        payload: expect.objectContaining({
                            decision: 'DONE',
                            outcomeStatus: 'PENDING_REVIEW',
                            deliveryAcceptedAt: '2026-04-16T06:04:30.000Z',
                        }),
                    }),
                ],
            })
        )
    })

    it('publishes running stage changes as a projector-eligible server batch', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_running',
            noop: false,
            replayed: true,
        })
        const publisher = new PrismaServerRunEventPublisher(
            {} as never,
            {
                persist,
            } as never
        )

        await publisher.publishStageChanged({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            stage: 'RUNNING',
            attemptStatus: 'RUNNING',
            stageKey: 'session_1',
            summary: 'Runtime host started execution',
            startedAt: new Date('2026-04-16T06:04:00.000Z'),
            occurredAt: new Date('2026-04-16T06:04:00.000Z'),
            payload: {
                runtimeSessionRef: 'session_1',
                hostExecutionRef: 'platform_exec_1',
            },
        })

        expect(persist).toHaveBeenCalledWith(
            expect.objectContaining({
                batchId: 'srv:stage-changed:attempt_1:running:session_1',
                source: 'runtime-server',
                events: [
                    expect.objectContaining({
                        eventId: 'srv_evt:attempt_1:stage_changed:running:session_1',
                        type: 'STAGE_CHANGED',
                        stage: 'RUNNING',
                        payload: expect.objectContaining({
                            attemptStatus: 'RUNNING',
                            startedAt: '2026-04-16T06:04:00.000Z',
                            runtimeSessionRef: 'session_1',
                            hostExecutionRef: 'platform_exec_1',
                        }),
                    }),
                ],
            })
        )
    })

    it('publishes re-dispatch batches with a distinct dispatch key', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_redispatch',
            noop: false,
            replayed: true,
        })
        const publisher = new PrismaServerRunEventPublisher(
            {} as never,
            {
                persist,
            } as never
        )

        await publisher.publishRunDispatched({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            requiresPickupLease: true,
            dispatchKey: 4,
            occurredAt: new Date('2026-04-16T06:05:30.000Z'),
        })

        expect(persist).toHaveBeenCalledWith(
            expect.objectContaining({
                batchId: 'srv:run-dispatched:attempt_1:4',
                events: [
                    expect.objectContaining({
                        eventId: 'srv_evt:attempt_1:run_dispatched:4',
                        type: 'RUN_DISPATCHED',
                    }),
                ],
            })
        )
    })

    it('publishes stale lease expiry as a projector-eligible server batch', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_lease_expired',
            noop: false,
            replayed: true,
        })
        const publisher = new PrismaServerRunEventPublisher(
            {} as never,
            {
                persist,
            } as never
        )

        await publisher.publishLeaseExpired({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            expiredPickupLeaseVersion: 3,
            attemptStatus: 'ABANDONED',
            leaseStatus: 'RECLAIMED',
            summary: 'Stale lease expired and requires manual review',
            blockerCode: 'LEASE_RECLAIMED',
            abandonedRequiresManualReview: true,
            occurredAt: new Date('2026-04-16T06:07:00.000Z'),
        })

        expect(persist).toHaveBeenCalledWith(
            expect.objectContaining({
                batchId: 'srv:lease-expired:attempt_1:3',
                source: 'runtime-server',
                events: [
                    expect.objectContaining({
                        type: 'LEASE_EXPIRED',
                        stage: 'BLOCKED',
                        payload: expect.objectContaining({
                            attemptStatus: 'ABANDONED',
                            leaseStatus: 'RECLAIMED',
                            expiredPickupLeaseVersion: 3,
                            blockerCode: 'LEASE_RECLAIMED',
                            abandonedRequiresManualReview: true,
                        }),
                    }),
                ],
            })
        )
    })

    it('publishes cancel as a single server batch', async () => {
        const persist = vi.fn().mockResolvedValue({
            batchRecordId: 'batch_cancel',
            noop: false,
            replayed: true,
        })
        const publisher = new PrismaServerRunEventPublisher(
            {} as never,
            {
                persist,
            } as never
        )

        await publisher.publishRunCanceled({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            reason: 'Canceled by operator',
            occurredAt: new Date('2026-04-16T06:06:00.000Z'),
        })

        expect(persist).toHaveBeenCalledWith(
            expect.objectContaining({
                batchId: 'srv:run-canceled:attempt_1',
                events: [
                    expect.objectContaining({
                        type: 'RUN_CANCELED',
                        payload: expect.objectContaining({
                            attemptStatus: 'CANCELED',
                            reason: 'Canceled by operator',
                        }),
                    }),
                ],
            })
        )
    })
})
