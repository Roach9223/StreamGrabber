import { copy } from '@/copy'

// Same-origin only: the shell's server at /api/bets/* relays to the local engine.
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const init: RequestInit = body === undefined
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  const res = await fetch(path, init)
  if (!res.ok) {
    let message = copy.apiFailed(res.status)
    try {
      const data = (await res.json()) as { error?: string; message?: string }
      if (data && typeof data.error === 'string') message = data.error
      else if (data && typeof data.message === 'string') message = data.message
    } catch { /* not JSON */ }
    throw new Error(message)
  }
  return (await res.json()) as T
}
