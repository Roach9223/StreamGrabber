import { listenShell, openShell } from './shell'

test('openShell posts an open message with the hash to the shell window', () => {
  const post = vi.fn()
  const parent = { postMessage: post } as unknown as Window
  openShell('#/football', parent)
  expect(post).toHaveBeenCalledWith({ type: 'open', hash: '#/football' }, location.origin)
})

test('openShell does nothing when there is no shell', () => {
  expect(() => openShell('#/football', window)).not.toThrow()
})

test('listenShell selects the game the shell names and ignores anything else', () => {
  const onSelect = vi.fn()
  const stop = listenShell(onSelect)
  const send = (data: unknown, origin = location.origin) => window.dispatchEvent(new MessageEvent('message', { data, origin }))
  send({ type: 'select', gameId: '2026_09_TB_CHI' })
  expect(onSelect).toHaveBeenCalledWith('2026_09_TB_CHI')
  send({ type: 'select', gameId: '2026_09_BUF_MIN' }, 'https://evil.example')
  send({ type: 'open', hash: '#/football' })
  send({ type: 'select', gameId: 42 })
  expect(onSelect).toHaveBeenCalledTimes(1)
  stop()
  send({ type: 'select', gameId: '2026_09_BUF_MIN' })
  expect(onSelect).toHaveBeenCalledTimes(1)
})
