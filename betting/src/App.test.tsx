import { QueryClient } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { api } from './api/client'
import { copy } from './copy'
import { useStore } from './store'
import { BOARD, LIVE, RECORD } from './test/fixtures'

vi.mock('./api/client', () => ({ api: vi.fn() }))
const mockApi = vi.mocked(api)

const HEALTH = { up: true, ok: true, busy: null, week: 9, made: BOARD.made, lines_pulled: BOARD.lines_pulled, credits_left: 1081, halftime: true, final_call: true, closing: true }

type Routes = Partial<Record<string, (body?: unknown) => unknown | Promise<unknown>>>
const serve = (over: Routes = {}) => {
  const routes: Routes = {
    '/api/bets/health': () => HEALTH,
    '/api/bets/board': () => BOARD,
    '/api/bets/live': () => LIVE,
    '/api/bets/record': () => RECORD,
    ...over,
  }
  mockApi.mockImplementation(async (path: string, body?: unknown) => {
    const r = routes[path]
    if (!r) throw new Error(`no route ${path}`)
    return r(body) as never
  })
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })

beforeEach(() => {
  localStorage.clear()
  Element.prototype.scrollIntoView = vi.fn()
})

test('shows the page title', async () => {
  serve()
  render(<App client={client()} />)
  // The shell above the iframe already shows "Betting"; the app's own title is for the document, not the eye.
  expect(screen.getByRole('heading', { name: copy.title })).toHaveClass('sr-only')
})

test('one bug per game: the week, then in play, up next and finished', async () => {
  serve()
  render(<App client={client()} />)
  await screen.findByRole('tab', { name: /Bills at Vikings/ })
  const row = screen.getByRole('tablist', { name: copy.games })
  const tabs = within(row).getAllByRole('tab')
  expect(tabs).toHaveLength(1 + 13 + 2)
  expect(tabs[0]).toHaveAccessibleName(copy.weekBug)
  const at = (re: RegExp) => tabs.findIndex((t) => re.test(t.getAttribute('aria-label') ?? ''))
  expect(at(/Texans at Chargers/)).toBe(1)
  expect(at(/Bills at Vikings/)).toBeGreaterThan(at(/Cardinals at Seahawks/))
  expect(at(/Jaguars at Ravens/)).toBeGreaterThan(at(/Bills at Vikings/))
})

test('the first game in play is selected at load and ArrowRight moves the selection', async () => {
  serve()
  const user = userEvent.setup()
  render(<App client={client()} />)
  const first = await screen.findByRole('tab', { name: /Texans at Chargers/ })
  expect(first).toHaveAttribute('aria-selected', 'true')
  first.focus()
  await user.keyboard('{ArrowRight}')
  const next = screen.getByRole('tab', { name: /Cardinals at Seahawks/ })
  expect(next).toHaveAttribute('aria-selected', 'true')
  expect(first).toHaveAttribute('aria-selected', 'false')
  expect(next).toHaveFocus()
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
})

test('engine down shows the empty state with the start hint', async () => {
  serve({ '/api/bets/health': () => ({ up: false }) })
  render(<App client={client()} />)
  expect(await screen.findByText(copy.engineDown)).toBeInTheDocument()
  expect(screen.getByText(copy.engineHint)).toBeInTheDocument()
})

test('a failed live poll after data keeps the bugs and shows the stale badge', async () => {
  let fail = false
  serve({ '/api/bets/live': () => { if (fail) throw new Error('timeout'); return LIVE } })
  const qc = client()
  render(<App client={qc} />)
  await screen.findByRole('tab', { name: /Texans at Chargers/ })
  fail = true
  await qc.refetchQueries({ queryKey: ['live'] })
  expect(await screen.findByText(copy.stale)).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: /Texans at Chargers/ })).toBeInTheDocument()
})

test('Refresh shows progress while it runs and toasts when done', async () => {
  let done!: (v: unknown) => void
  serve({ '/api/bets/refresh': () => new Promise((r) => { done = r }) })
  const user = userEvent.setup()
  render(<App client={client()} />)
  const btn = await screen.findByRole('button', { name: copy.refresh })
  await user.click(btn)
  expect(await screen.findByRole('button', { name: copy.refreshing })).toBeDisabled()
  done(BOARD)
  expect(await screen.findByText(copy.refreshed)).toBeInTheDocument()
})

test('a failed Refresh toasts the error', async () => {
  serve({ '/api/bets/refresh': () => { throw new Error('The lines service said no.') } })
  const user = userEvent.setup()
  render(<App client={client()} />)
  await user.click(await screen.findByRole('button', { name: copy.refresh }))
  expect(await screen.findByText('The lines service said no.')).toBeInTheDocument()
})

test('the Week bug opens the week view and the record strip opens the record', async () => {
  serve()
  render(<App client={client()} />)
  await screen.findByRole('tab', { name: /Bills at Vikings/ })
  await userEvent.click(screen.getByRole('tab', { name: copy.weekBug }))
  expect(await screen.findByRole('region', { name: copy.bestPicks })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: copy.record }))
  expect(await screen.findByRole('heading', { name: copy.record })).toBeInTheDocument()
  // The record is not the week: the Week bug gives up its ring and the record strip takes it.
  expect(screen.getByRole('tab', { name: copy.weekBug })).toHaveAttribute('aria-selected', 'false')
  expect(screen.getByRole('button', { name: copy.record })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('region', { name: copy.kinds.prop })).toBeInTheDocument()
})

test('moving the selection records the direction for the pane slide', async () => {
  serve()
  render(<App client={client()} />)
  await screen.findByRole('tab', { name: /Bills at Vikings/ })
  const tabs = screen.getAllByRole('tab')
  await userEvent.click(tabs[12])
  expect(useStore.getState().dir).toBe('right')
  await userEvent.click(tabs[3])
  expect(useStore.getState().dir).toBe('left')
})

test('selecting another game shows that game at once; the 20 s hold does not carry the old game over', async () => {
  serve()
  render(<App client={client()} />)
  await screen.findByRole('tab', { name: /Bills at Vikings/ })
  await userEvent.click(screen.getByRole('tab', { name: /Rams at Commanders/ }))
  const left = screen.getByRole('region', { name: 'Picks' })
  expect(within(left).getByRole('heading', { name: new RegExp(`^${copy.yourPicksFinal}`) })).toBeInTheDocument()
  expect(within(left).queryByRole('heading', { name: copy.yourPicksLive })).toBeNull()
})

test('a Bet button on the shell board selects that game, even from the week view', async () => {
  serve()
  render(<App client={client()} />)
  await screen.findByRole('tab', { name: /Bills at Vikings/ })
  await userEvent.click(screen.getByRole('tab', { name: copy.weekBug }))
  expect(useStore.getState().view).toBe('week')
  act(() => { window.dispatchEvent(new MessageEvent('message', { data: { type: 'select', gameId: '2026_09_BUF_MIN' }, origin: location.origin })) })
  expect(useStore.getState()).toMatchObject({ view: 'game', gameId: '2026_09_BUF_MIN' })
  expect(screen.getByRole('tab', { name: /Bills at Vikings/ })).toHaveAttribute('aria-selected', 'true')
})

test('a remembered game before kickoff stands when the live poll answers before the board', async () => {
  localStorage.setItem('betting.gameId', '2026_09_BUF_MIN')
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  serve({ '/api/bets/board': () => held.then(() => BOARD) })
  render(<App client={client()} />)
  // The live poll has answered; the board has not. Nothing may pick a default yet.
  await screen.findByText(copy.loading)
  expect(useStore.getState().gameId).toBe('2026_09_BUF_MIN')
  await act(async () => { release(); await held })
  await screen.findByRole('tab', { name: /Bills at Vikings/ })
  expect(useStore.getState().gameId).toBe('2026_09_BUF_MIN')
  expect(screen.getByRole('tab', { name: /Bills at Vikings/ })).toHaveAttribute('aria-selected', 'true')
})

test('the bug row and the game page run on the same 20 s hold as the left column', async () => {
  serve()
  const c = client()
  render(<App client={c} />)
  const bug = await screen.findByRole('tab', { name: /Texans at Chargers/ })
  expect(bug).toHaveTextContent('38')
  // A fresh poll lands with a new score; the page must not show it for 20 s.
  const next = JSON.parse(JSON.stringify(LIVE)) as typeof LIVE
  const hou = next.games.find((g) => g.game_id === '2026_09_HOU_LAC')!
  hou.live.away.score = 45
  hou.live.detail = '9:30 - 4th'
  await act(async () => { c.setQueryData(['live'], next); await new Promise((r) => setTimeout(r, 50)) })
  expect(screen.getByRole('tab', { name: /Texans at Chargers/ })).toHaveTextContent('38')
  expect(screen.getByRole('tab', { name: /Texans at Chargers/ })).not.toHaveTextContent('45')
  expect(screen.getByRole('tab', { name: /Texans at Chargers/ })).toHaveTextContent('12:47')
})

test('while the board loads the page says so, and a failed first load offers a retry', async () => {
  let fail = true
  serve({ '/api/bets/board': () => { if (fail) throw new Error('engine busy'); return BOARD } })
  render(<App client={client()} />)
  expect(await screen.findByText(copy.boardFailed)).toBeInTheDocument()
  expect(screen.getByText('engine busy')).toBeInTheDocument()
  fail = false
  await userEvent.click(screen.getByRole('button', { name: copy.retry }))
  expect(await screen.findByRole('tab', { name: /Bills at Vikings/ })).toBeInTheDocument()
})

test('the board shows a loading line before its first answer', async () => {
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  serve({ '/api/bets/board': () => held.then(() => BOARD) })
  render(<App client={client()} />)
  expect(await screen.findByText(copy.loading)).toBeInTheDocument()
  await act(async () => { release(); await held })
  await screen.findByRole('tab', { name: /Bills at Vikings/ })
  expect(screen.queryByText(copy.loading)).toBeNull()
})
