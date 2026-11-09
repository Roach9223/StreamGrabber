import { act } from '@testing-library/react'

beforeEach(() => { localStorage.clear(); vi.resetModules() })

test('the book comes from the shell key and writes back to it', async () => {
  localStorage.setItem('book', 'fanduel')
  const { useStore } = await import('./store')
  expect(useStore.getState().book).toBe('fanduel')
  act(() => useStore.getState().set({ book: 'underdog' }))
  expect(localStorage.getItem('book')).toBe('underdog')
})

test('an unknown shell book falls back to underdog', async () => {
  localStorage.setItem('book', 'bovada')
  const { useStore } = await import('./store')
  expect(useStore.getState().book).toBe('underdog')
})

test('the selected game and tab persist, the view does not', async () => {
  const { useStore } = await import('./store')
  act(() => useStore.getState().set({ gameId: '2026_09_TB_CHI', tab: 'props', view: 'record' }))
  vi.resetModules()
  const again = (await import('./store')).useStore
  expect(again.getState().gameId).toBe('2026_09_TB_CHI')
  expect(again.getState().tab).toBe('props')
  expect(again.getState().view).toBe('game')
})

test('defaults are sane', async () => {
  const { useStore } = await import('./store')
  const s = useStore.getState()
  expect(s.view).toBe('game')
  expect(s.tab).toBe('props')
  expect(s.edgesOnly).toBe(false)
  expect(s.pos).toBe('all')
  expect(s.market).toBe('all')
  expect(s.gameId).toBeNull()
})
