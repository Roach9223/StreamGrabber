import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

// The motion grammar, three moves and no loops:
// a pane slides in from the side the selection moved, a count rolls once when it changes,
// a cell's border flashes once in the new state color. Reduced motion keeps the fade and drops the travel.

export type Dir = 'left' | 'right'

// Remounts its content when `id` changes, so the slide plays from the direction given.
export function Slide({ id, dir, className, children }: { id: string; dir: Dir; className?: string; children: React.ReactNode }) {
  return (
    <div key={id} data-dir={dir} className={cn('slide-in', className)}>
      {children}
    </div>
  )
}

// A number that rolls up into place when it changes. The key makes each value a fresh node.
export function Roll({ value, className }: { value: number | string; className?: string }) {
  return (
    <span key={String(value)} className={cn('roll-in inline-block', className)}>
      {value}
    </span>
  )
}

// The state after a change, for one flash; null at mount and once the flash has played.
export function useFlash(state: string | undefined, ms = 700) {
  const prev = useRef(state)
  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => {
    if (prev.current === state) return
    prev.current = state
    if (!state) return
    setFlash(state)
    const t = setTimeout(() => setFlash(null), ms)
    return () => clearTimeout(t)
  }, [state, ms])
  return flash
}
