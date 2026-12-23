import { POST as legacyPOST } from '../route'

export const maxDuration = 300

type LegacyLineEvent = {
  type: string
  [key: string]: unknown
}

function safeParseJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

function mapLegacyLine(line: string): LegacyLineEvent | null {
  const trimmed = line.trim()
  if (!trimmed) return null

  const matched = trimmed.match(/^(\w):([\s\S]*)$/)
  if (!matched) {
    return {
      type: 'text_delta',
      text: trimmed,
    }
  }

  const [, channel, rawPayload] = matched
  const payload = safeParseJson(rawPayload)

  switch (channel) {
    case '0':
      return {
        type: 'text_delta',
        text: typeof payload === 'string' ? payload : rawPayload,
      }
    case 'r':
      return {
        type: 'reasoning_delta',
        text: typeof payload === 'string' ? payload : rawPayload,
      }
    case '9':
      return {
        type: 'tool_call',
        ...(typeof payload === 'object' && payload ? payload : { payload }),
      }
    case 'a':
      return {
        type: 'tool_result',
        ...(typeof payload === 'object' && payload ? payload : { payload }),
      }
    case 'p':
      return {
        type: 'plan',
        ...(typeof payload === 'object' && payload ? payload : { payload }),
      }
    case 'd':
    case 'e':
      return {
        type: 'done',
        ...(typeof payload === 'object' && payload ? payload : { payload }),
      }
    default:
      return {
        type: 'legacy_event',
        channel,
        payload,
      }
  }
}

export async function POST(req: Request) {
  const legacyResponse = await legacyPOST(req)
  const contentType = legacyResponse.headers.get('content-type') || ''

  // 非流式响应（如 HITL JSON）直接透传
  if (!legacyResponse.body || contentType.includes('application/json')) {
    return legacyResponse
  }

  const reader = legacyResponse.body.getReader()
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()

  let buffer = ''

  const stream = new ReadableStream({
    async start(controller) {
      try {
        while (true) {
          const { done, value } = await reader.read()

          if (done) {
            if (buffer.trim()) {
              const finalEvent = mapLegacyLine(buffer)
              if (finalEvent) {
                controller.enqueue(encoder.encode(`${JSON.stringify(finalEvent)}\n`))
              }
            }
            controller.close()
            break
          }

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''

          for (const line of lines) {
            const mapped = mapLegacyLine(line)
            if (!mapped) continue
            controller.enqueue(encoder.encode(`${JSON.stringify(mapped)}\n`))
          }
        }
      } catch (error) {
        controller.error(error)
      }
    },
  })

  const headers = new Headers(legacyResponse.headers)
  headers.set('Content-Type', 'application/x-ndjson; charset=utf-8')
  headers.delete('Content-Length')

  return new Response(stream, {
    status: legacyResponse.status,
    statusText: legacyResponse.statusText,
    headers,
  })
}
