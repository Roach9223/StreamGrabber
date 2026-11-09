// The one message to the shell window: open a view by hash, so a game in play can jump to its stream.
export function openShell(hash: string, shell: Window = window.parent) {
  if (shell === window) return
  shell.postMessage({ type: 'open', hash }, location.origin)
}

// The one message from the shell: a Bet button on its board names a game to show. Returns the stop function.
export function listenShell(onSelect: (gameId: string) => void) {
  const handler = (e: MessageEvent) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'select') return
    if (typeof e.data.gameId === 'string') onSelect(e.data.gameId)
  }
  window.addEventListener('message', handler)
  return () => window.removeEventListener('message', handler)
}
