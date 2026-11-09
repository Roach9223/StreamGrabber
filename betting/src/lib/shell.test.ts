import { openShell } from './shell'

test('openShell posts an open message with the hash to the shell window', () => {
  const post = vi.fn()
  const parent = { postMessage: post } as unknown as Window
  openShell('#/football', parent)
  expect(post).toHaveBeenCalledWith({ type: 'open', hash: '#/football' }, location.origin)
})

test('openShell does nothing when there is no shell', () => {
  expect(() => openShell('#/football', window)).not.toThrow()
})
