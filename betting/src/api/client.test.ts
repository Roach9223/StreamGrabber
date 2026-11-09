import { api } from './client'
import { copy } from '@/copy'

afterEach(() => vi.unstubAllGlobals())

test('a GET returns the parsed body', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })))
  await expect(api<{ ok: boolean }>('/api/bets/health')).resolves.toEqual({ ok: true })
})

test('a body makes it a POST with JSON', async () => {
  const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  await api('/api/bets/refresh', { scope: 'board' })
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
  expect(init.method).toBe('POST')
  expect(init.body).toBe('{"scope":"board"}')
})

test('a failing status throws a readable error, with the server message when it has one', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'engine busy' }), { status: 503 })))
  await expect(api('/api/bets/board')).rejects.toThrow('engine busy')
  vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
  await expect(api('/api/bets/board')).rejects.toThrow(copy.apiFailed(500))
})
