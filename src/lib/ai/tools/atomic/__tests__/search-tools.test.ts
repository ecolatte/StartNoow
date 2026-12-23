import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { webSearch } from '../search-tools'
import type { ToolExecutionContext } from '../../types'

describe('webSearch', () => {
  const originalTavilyApiKey = process.env.TAVILY_API_KEY

  beforeEach(() => {
    vi.useFakeTimers()
    process.env.TAVILY_API_KEY = 'test_tavily_key'
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    if (originalTavilyApiKey === undefined) {
      delete process.env.TAVILY_API_KEY
    } else {
      process.env.TAVILY_API_KEY = originalTavilyApiKey
    }
  })

  it('automatically stops a long-running Tavily request', async () => {
    const fetchMock = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'))
        })
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const promise = webSearch.execute(
      {
        query: 'StartNoow MCP 使用教程',
        searchDepth: 'basic',
      },
      createToolContext()
    )

    await vi.advanceTimersByTimeAsync(20_000)
    const result = await promise

    expect(result.success).toBe(false)
    expect(result.message).toBe('联网搜索超时，已自动停止')
    expect(result.data).toMatchObject({
      timeoutMs: 20_000,
      reason: 'web_search_timeout',
    })
  })

  it('limits web searches within one tool execution context', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        query: 'StartNoow',
        answer: 'answer',
        results: [],
        response_time: 120,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const context = createToolContext()

    await webSearch.execute({ query: 'StartNoow 1' }, context)
    await webSearch.execute({ query: 'StartNoow 2' }, context)
    await webSearch.execute({ query: 'StartNoow 3' }, context)
    const blocked = await webSearch.execute({ query: 'StartNoow 4' }, context)

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(blocked).toMatchObject({
      success: false,
      data: {
        limit: 3,
        reason: 'per_turn_web_search_limit',
      },
    })
  })

  it('clamps search parameters before calling Tavily', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        query: 'StartNoow',
        results: [],
        response_time: 90,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await webSearch.execute(
      {
        query: '  StartNoow  ',
        maxResults: '20',
        includeDomains: Array.from({ length: 10 }, (_, index) => `example${index}.com`),
      },
      createToolContext()
    )

    const request = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(request).toMatchObject({
      query: 'StartNoow',
      max_results: 10,
    })
    expect(request.include_domains).toHaveLength(10)
  })
})

function createToolContext(): ToolExecutionContext {
  return {
    userId: 'user_1',
    workspaceId: 'workspace_1',
    metadata: {},
  }
}
