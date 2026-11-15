import { useEffect, useRef } from 'react'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import type { BookKey, Game, LivePayload } from '@/api/types'
import { copy } from '@/copy'
import { cn } from '@/lib/utils'
import { bugCount, gameState, liveFor } from '@/lib/games'
import { useStore } from '@/store'
import { Bug, FinalChip } from './Bug'

interface Props {
  games: Game[]
  live?: LivePayload
  book: BookKey
  selectedId: string | null
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="presentation" className="flex shrink-0 flex-col gap-1.5">
      <span aria-hidden className="text-2xs font-medium uppercase tracking-wide text-muted">{label}</span>
      {children}
    </div>
  )
}

// The strip is ordered by what matters now: the week, games in play, games to come, then the
// finished ones as chips. It is one tab strip, so the keys walk it in the order it is drawn.
export function BugRow({ games, live, book, selectedId }: Props) {
  const view = useStore((s) => s.view)
  const set = useStore((s) => s.set)
  const rowRef = useRef<HTMLDivElement>(null)
  const focusNext = useRef<string | null>(null)
  // The record is opened from the left column and is not a stop on this strip: nothing is ringed
  // for it, and the Week bug keeps the strip's one tab stop.
  const weekSelected = view === 'week'
  const offGame = view !== 'game'

  const withState = games.map((g) => ({ g, lv: liveFor(live, g.game_id), state: gameState(g, liveFor(live, g.game_id)) }))
  const on = withState.filter((x) => x.state === 'live')
  const next = withState.filter((x) => x.state === 'pre')
  const done = withState.filter((x) => x.state === 'final')

  const ids = ['week', ...[...on, ...next, ...done].map((x) => x.g.game_id)]
  const current = offGame ? 0 : Math.max(0, ids.indexOf(selectedId ?? ''))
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

  const bug = ({ g, lv, state }: (typeof withState)[number]) => {
    const selected = !offGame && g.game_id === selectedId
    return (
      <Bug key={g.game_id} game={g} live={lv} state={state} count={bugCount(g, book, lv)} selected={selected}
        tabIndex={selected ? 0 : -1} onSelect={() => pick(ids.indexOf(g.game_id))} />
    )
  }

  return (
    <ScrollArea ref={areaRef} type="always" className="h-[116px] shrink-0 border-b border-line">
      <div ref={rowRef} role="tablist" aria-label={copy.games} onKeyDown={onKey} className="flex h-[116px] items-start gap-4 px-6 pt-2.5">
        <Group label={copy.groupWeek}>
          <button
            type="button"
            role="tab"
            aria-selected={weekSelected}
            aria-label={copy.weekBug}
            tabIndex={offGame ? 0 : -1}
            data-game="week"
            onClick={() => pick(0)}
            className={cn(
              'flex h-[72px] w-[150px] shrink-0 flex-col justify-center gap-1 rounded-md bg-panel px-3 text-left outline-none ring-ink transition-[box-shadow] duration-150',
              weekSelected ? 'ring-2' : 'hover:bg-raised focus-visible:ring-2',
            )}
          >
            <span className="text-sm font-semibold">{copy.weekBug}</span>
            <span className="text-xs text-muted">{copy.weekLine}</span>
          </button>
        </Group>
        {on.length > 0 && <Group label={copy.groupLive}><div role="presentation" className="flex gap-2">{on.map(bug)}</div></Group>}
        {next.length > 0 && <Group label={copy.groupNext}><div role="presentation" className="flex gap-2">{next.map(bug)}</div></Group>}
        {done.length > 0 && (
          <Group label={copy.groupDone}>
            <div role="presentation" className="grid grid-flow-col grid-rows-2 gap-1.5">
              {done.map(({ g, lv }) => {
                const selected = !offGame && g.game_id === selectedId
                return (
                  <FinalChip key={g.game_id} game={g} live={lv} record={lv?.books[book]?.record} selected={selected}
                    tabIndex={selected ? 0 : -1} onSelect={() => pick(ids.indexOf(g.game_id))} />
                )
              })}
            </div>
          </Group>
        )}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
