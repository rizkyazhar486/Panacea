import { request } from 'node:http'

type Environment = Readonly<Record<string, string | undefined>>
type Message = { role: 'user' | 'assistant'; content: string | ReadonlyArray<{ type: string; text?: string }> }
export type AiRuntime = { mode: 'external' } | { mode: 'disabled' } | { mode: 'local-only'; port: number; model: string }
const MAX_RESPONSE_BYTES = 1_048_576
const TIMEOUT_MS = 25_000

export function resolveAiRuntime(env: Environment): AiRuntime {
  const profile = env.PANACEA_DEPLOYMENT_PROFILE ?? 'public'
  if (profile !== 'public' && profile !== 'hospital') return { mode: 'disabled' }
  const mode = env.PANACEA_AI_RUNTIME ?? (profile === 'hospital' ? 'disabled' : 'external')
  if (mode === 'external' && profile === 'public') return { mode: 'external' }
  if (mode !== 'local-only') return { mode: 'disabled' }

  const rawPort = env.PANACEA_LOCAL_AI_PORT ?? '8000'
  const port = Number(rawPort)
  const model = env.PANACEA_LOCAL_AI_MODEL ?? ''
  if (!/^\d{1,5}$/.test(rawPort) || port < 1 || port > 65535 ||
      !/^[A-Za-z0-9_./:-]{1,160}$/.test(model)) return { mode: 'disabled' }
  return { mode: 'local-only', port, model }
}

export async function dispatchAiRuntime<T>(
  runtime: AiRuntime,
  runLocal: (settings: Extract<AiRuntime, { mode: 'local-only' }>) => Promise<T>,
  runExternal: () => Promise<T>,
): Promise<T> {
  if (runtime.mode === 'local-only') return runLocal(runtime)
  if (runtime.mode === 'external') return runExternal()
  throw new Error('ai_runtime_disabled')
}

export async function callLoopbackModel(
  runtime: Extract<AiRuntime, { mode: 'local-only' }>,
  system: string,
  messages: ReadonlyArray<Message>,
  maxTokens: number,
  json: boolean,
): Promise<string> {
  const plainMessages = messages.map(({ role, content }) => {
    if (typeof content === 'string') return { role, content }
    return {
      role,
      content: content.map((block) => {
        if (!block || block.type !== 'text' || typeof block.text !== 'string') {
          throw new Error('clinical_egress_blocked:local_text_only')
        }
        return block.text
      }).join('\n'),
    }
  })
  const payload = JSON.stringify({
    model: runtime.model,
    messages: [{ role: 'system', content: system }, ...plainMessages],
    max_tokens: Math.min(Math.max(maxTokens, 1), 8192),
    stream: false,
    ...(json ? { response_format: { type: 'json_object' } } : {}),
  })
  return new Promise((resolve, reject) => {
    const deadline = AbortSignal.timeout(TIMEOUT_MS)
    const outbound = request({
      // Do not accept a URL, resolve DNS, use a shared agent, or follow redirects.
      hostname: '127.0.0.1',
      port: runtime.port,
      path: '/v1/chat/completions',
      method: 'POST',
      agent: false,
      signal: deadline,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
    }, (response) => {
      if (response.statusCode !== 200) {
        response.destroy()
        reject(new Error('local_ai_unavailable'))
        return
      }
      let size = 0
      const chunks: Buffer[] = []
      response.on('error', () => reject(new Error('local_ai_unavailable')))
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > MAX_RESPONSE_BYTES) {
          response.destroy()
          reject(new Error('local_ai_unavailable'))
          return
        }
        chunks.push(chunk)
      })
      response.on('end', () => {
        try {
          const result = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
            choices?: Array<{ message?: { content?: unknown } }>
          }
          const output = result.choices?.[0]?.message?.content
          if (typeof output !== 'string' || !output.trim()) throw new Error()
          resolve(output)
        } catch {
          reject(new Error('local_ai_unavailable'))
        }
      })
    })
    outbound.on('error', () => reject(new Error('local_ai_unavailable')))
    outbound.end(payload)
  })
}
