import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StartNoowRuntimeMcpClient } from '../http-client'

describe('StartNoowRuntimeMcpClient RD engineer MVP helpers', () => {
    const fetchFn = vi.fn()

    beforeEach(() => {
        vi.clearAllMocks()
    })

    function createClient() {
        return new StartNoowRuntimeMcpClient({
            baseUrl: 'http://localhost:3000',
            localAccessToken: 'local-token',
            workspaceId: 'workspace_1',
            fetchFn,
        })
    }

    it('creates and lists Ask Human requests through formal runtime routes', async () => {
        fetchFn
            .mockResolvedValueOnce(new Response(JSON.stringify({
                id: 'ask_1',
                taskId: 'task_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                type: 'BLOCKER_RESOLUTION',
                status: 'OPEN',
                title: 'Need confirmation',
                question: 'Need confirmation?',
                contextSummary: null,
                impactSummary: null,
                blockerCode: 'BLOCKER_1',
                options: [],
                recommendedOptionValue: null,
                createdAt: '2026-04-26T04:00:00.000Z',
                updatedAt: '2026-04-26T04:00:00.000Z',
            }), { status: 201 }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                items: [],
            }), { status: 200 }))

        const client = createClient()

        const created = await client.createAskHumanRequest({
            taskId: 'task_1',
            runId: 'run_1',
            attemptId: 'attempt_1',
            type: 'BLOCKER_RESOLUTION',
            title: 'Need confirmation',
            question: 'Need confirmation?',
            blockerCode: 'BLOCKER_1',
        })
        const listed = await client.listOpenAskHumanRequests({
            taskId: 'task_1',
        })

        const [createUrl, createInit] = fetchFn.mock.calls[0] as [URL, RequestInit]
        const [listUrl, listInit] = fetchFn.mock.calls[1] as [URL, RequestInit]
        expect(created.id).toBe('ask_1')
        expect(listed.items).toEqual([])
        expect(createUrl.toString()).toBe('http://localhost:3000/api/ai/ask-human-requests')
        expect(createInit.method).toBe('POST')
        expect(JSON.parse(String(createInit.body))).toEqual({
            workspaceId: 'workspace_1',
            projectId: undefined,
            taskId: 'task_1',
            runId: 'run_1',
            attemptId: 'attempt_1',
            executionThreadId: undefined,
            employeeId: undefined,
            type: 'BLOCKER_RESOLUTION',
            title: 'Need confirmation',
            question: 'Need confirmation?',
            contextSummary: undefined,
            impactSummary: undefined,
            blockerCode: 'BLOCKER_1',
            options: undefined,
            recommendedOptionValue: undefined,
        })
        expect(listUrl.toString()).toBe('http://localhost:3000/api/ai/ask-human-requests/open?workspaceId=workspace_1&taskId=task_1')
        expect(listInit.method).toBe('GET')
    })

    it('reads and searches context resources through formal runtime routes', async () => {
        fetchFn
            .mockResolvedValueOnce(new Response(JSON.stringify({
                resourceType: 'TASK',
                resourceId: 'task_1',
                title: 'Task 1',
                summary: 'Task summary',
                content: 'Task content',
                structuredPayload: {
                    status: 'ACTIVE',
                },
                version: '2026-04-26T04:00:00.000Z',
            }), { status: 200 }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                items: [
                    {
                        resourceType: 'TASK',
                        resourceId: 'task_1',
                        title: 'Task 1',
                        snippet: 'Task summary',
                        score: 70,
                        version: '2026-04-26T04:00:00.000Z',
                    },
                ],
            }), { status: 200 }))

        const client = createClient()

        const read = await client.readContextResource({
            resourceType: 'TASK',
            resourceId: 'task_1',
            mode: 'FULL',
        })
        const search = await client.searchContextResources({
            query: 'runtime',
            resourceTypes: ['TASK'],
            limit: 5,
        })

        const [readUrl, readInit] = fetchFn.mock.calls[0] as [URL, RequestInit]
        const [searchUrl, searchInit] = fetchFn.mock.calls[1] as [URL, RequestInit]
        expect(read.content).toBe('Task content')
        expect(search.items[0]?.resourceId).toBe('task_1')
        expect(readUrl.toString()).toBe('http://localhost:3000/api/ai/context/read')
        expect(JSON.parse(String(readInit.body))).toEqual({
            workspaceId: 'workspace_1',
            resourceType: 'TASK',
            resourceId: 'task_1',
            version: undefined,
            mode: 'FULL',
        })
        expect(searchUrl.toString()).toBe('http://localhost:3000/api/ai/context/search')
        expect(JSON.parse(String(searchInit.body))).toEqual({
            workspaceId: 'workspace_1',
            query: 'runtime',
            resourceTypes: ['TASK'],
            limit: 5,
        })
    })
})
