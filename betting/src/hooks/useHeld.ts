import { useEffect, useRef, useState } from 'react'

type Entry<T> = { at: number; value: T }

// Holds live values back so what the page says lines up with the stream, which plays about
// 20 s behind. Keeps every snapshot it is given and shows the newest one older than ms;
// before any is, it shows the oldest it has rather than nothing.
export function useHeld<T>(value: T | undefined, ms = 20000): T | undefined {
  const ring = useRef<Entry<T>[]>([])
  const [, tick] = useState(0)

  const last = ring.current[ring.current.length - 1]
  if (value !== undefined && (!last || last.value !== value)) {
    ring.current.push({ at: Date.now(), value })
  }

  const now = Date.now()
  let shown: Entry<T> | undefined
  for (const e of ring.current) if (now - e.at > ms) shown = e
  if (shown) {
    const i = ring.current.indexOf(shown)
    if (i > 0) ring.current.splice(0, i)
  } else {
    shown = ring.current[0]
  }

  // Wake up when the next snapshot comes of age, so the held value moves without new input.
  const next = ring.current.find((e) => now - e.at <= ms)
  const wait = next ? next.at + ms - now + 1 : null
  useEffect(() => {
    if (wait == null) return
    const id = setTimeout(() => tick((n) => n + 1), wait)
    return () => clearTimeout(id)
  }, [wait, ring.current.length])

  return shown?.value
}
