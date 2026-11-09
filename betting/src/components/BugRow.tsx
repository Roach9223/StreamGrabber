import { useEffect, useRef } from 'react'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import type { BookKey, Game, LivePayload } from '@/api/types'
import { copy } from '@/copy'
import { cn } from '@/lib/utils'
import { bugCount, gameState, liveFor } from '@/lib/games'
import { useStore } from '@/store'
import { Bug } from './Bug'

interface Props {
  games: Game[]
  live?: LivePayload
  book: BookKey
  selectedId: string | null
}

export function BugRow({ games, live, book, selectedId }: Props) {
  const view = useStore((s) => s.view)
  const set = useStore((s) => s.set)
  const rowRef = useRef<HTMLDivElement>(null)
  const focusNext = useRef<string | null>(null)
  const weekSelected = view === 'week'

  // Keys move the selection, not just the focus: this is a tab strip, what you land on is what shows.
  const ids = ['week', ...games.map((g) => g.game_id)]
  const current = weekSelected ? 0 : Math.max(0, ids.indexOf(selectedId ?? ''))
  const pick = (i: number) => {
    const at = Math.min(ids.length - 1, Math.max(0, i))
    const id = ids[at]
    const dir = at < current ? 'left' : 'right'
    if (id === 'week') set({ view: 'week', dir })
    else set({ view: 'game', gameId: id, dir })
    focusNext.current = id
  }
  // Focus follows the selection once the new bug has drawn.
  useEffect(() => {
    const id = focusNext.current
    if (!id) return
    focusNext.current = null
    const el = rowRef.current?.querySelector<HTMLElement>(`[data-game="${id}"]`)
    el?.focus()
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (step) { e.preventDefault(); pick(current + step) }
    else if (e.key === 'Home') { e.preventDefault(); pick(0) }
    else if (e.key === 'End') { e.preventDefault(); pick(ids.length - 1) }
  }

  // A mouse wheel scrolls up and down; the row only goes sideways, so the wheel moves it sideways.
  const areaRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const vp = areaRef.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')
    if (!vp) return
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      e.preventDefault()
      vp.scrollLeft += e.deltaY
    }
    vp.addEventListener('wheel', onWheel, { passive: false })
    return () => vp.removeEventListener('wheel', onWheel)
  }, [])

  // The selected bug is in view when the page opens and whenever the selection moves.
  useEffect(() => {
    rowRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selectedId, games.length])

  return (
    <ScrollArea ref={areaRef} type="always" className="h-[92px] shrink-0 border-b border-line">
      <div ref={rowRef} role="tablist" aria-label={copy.games} onKeyDown={onKey} className="flex h-[92px] items-center gap-2 px-6">
        <button
          type="button"
          role="tab"
          aria-selected={weekSelected}
          aria-label={copy.weekBug}
          tabIndex={weekSelected ? 0 : -1}
          data-game="week"
          onClick={() => pick(0)}
          className={cn(
            'flex h-[72px] w-[196px] shrink-0 flex-col justify-center gap-1 rounded-md bg-panel px-3 text-left outline-none ring-ink transition-[box-shadow] duration-150',
            weekSelected ? 'ring-2' : 'hover:bg-raised focus-visible:ring-2',
          )}
        >
          <span className="text-sm font-semibold">{copy.weekBug}</span>
          <span className="text-xs text-muted">{copy.weekLine}</span>
        </button>
        {games.map((g) => {
          const lv = liveFor(live, g.game_id)
          const selected = !weekSelected && g.game_id === selectedId
          return (
            <Bug
              key={g.game_id}
              game={g}
              live={lv}
              state={gameState(g, lv)}
              count={bugCount(g, book, lv)}
              selected={selected}
              tabIndex={selected ? 0 : -1}
              onSelect={() => pick(ids.indexOf(g.game_id))}
            />
          )
        })}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
