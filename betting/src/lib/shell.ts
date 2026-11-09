// The one message to the shell window: open a view by hash, so a game in play can jump to its stream.
export function openShell(hash: string, shell: Window = window.parent) {
  if (shell === window) return
  shell.postMessage({ type: 'open', hash }, location.origin)
}
