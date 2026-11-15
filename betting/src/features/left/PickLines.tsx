import { useState } from 'react'
import type { BookKey, Game, Leg, LegLive, Side } from '@/api/types'
import { Roll, useFlash } from '@/components/motion'
import { copy } from '@/copy'
import { fmtChance, fmtEdge, fmtLine, fmtPrice } from '@/lib/format'
import { liveGap, paceReady, picks } from '@/lib/games'
import { roleFor } from '@/lib/slots'
import { cn } from '@/lib/utils'
import { stateWord } from '@/lib/words'
import { PickBrief } from './PickBrief'

export const stateTone = (s: string | undefined) =>
  s === 'won' || s === 'ahead' ? 'text-green' : s === 'lost' ? 'text-red' : s === 'behind' ? 'text-ink' : 'text-muted'
const fill = (s: string | undefined) => (s === 'won' || s === 'ahead' ? 'bg-green' : s === 'lost' ? 'bg-red' : 'bg-ink')

// The count against the line: a bar to the count, a tick at the line.
export function Meter({ have, line, state }: { have: number; line: number; state: string | undefined }) {
  const max = Math.max(line * 1.6, have * 1.1, 1)
  return (
    <span role="meter" aria-valuemin={0} aria-valuemax={line} aria-valuenow={have} aria-label={`${have} of ${line}`} className="relative mt-1.5 block h-1 w-full rounded-sm bg-line-strong">
      <span className={cn('absolute inset-y-0 left-0 rounded-sm', fill(state))} style={{ width: `${Math.min(100, (have / max) * 100)}%` }} />
      <span className="absolute -top-[3px] h-2.5 w-0.5 bg-ink" style={{ left: `${(line / max) * 100}%` }} />
    </span>
  )
}

// What a pick in play still needs or can spare, and its pace once a quarter has been played.
export function GapNote({ side, line, lv, className }: { side: Side; line: number; lv: LegLive; className?: string }) {
  const gap = lv.have == null ? null : liveGap(side, line, lv.have)
  if (!gap && !paceReady(lv)) return null
  return (
    <span className={cn('text-muted', className)}>
      {gap && ('needs' in gap ? copy.needs(gap.needs) : copy.spare(gap.spare))}
      {gap && paceReady(lv) && ' · '}
      {paceReady(lv) && <>{copy.pace} {fmtLine(lv.pace!, 1)}</>}
    </span>
  )
}

// One pick, once. Before kickoff it leads with the chance and the edge; once there is a count it
// leads with the count against the line, and after the game with the final number and the result.
export function PickLine({ leg, tag, final, onOpen }: { leg: Leg; tag: string | null; final?: boolean; onOpen?: () => void }) {
  const lv = leg.live
  const counted = lv && lv.have != null
  const settled = lv && (lv.state === 'won' || lv.state === 'lost' || lv.state === 'push')
  const done = final || settled
  const flash = useFlash(lv?.state)
  const body = (
    <>
      <span className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="truncate font-semibold">{leg.player}</span>
            {tag && <span className="num shrink-0 text-xs text-muted">{tag}</span>}
          </span>
          <span className="truncate text-sm text-muted">
            {leg.label}
            {!counted && leg.price != null && <span className="num"> {fmtPrice(leg.price)}</span>}
            {leg.pred != null && <> · {final ? copy.weProjected : copy.weProject} <span className="num">{fmtLine(leg.pred, 1)}</span></>}
          </span>
        </span>
        {counted ? (
          <span className="flex flex-col items-end">
            <span className="num text-lg font-semibold leading-tight">
              <Roll value={lv.have!} /> <span className="text-xs font-normal text-muted">{final ? copy.finalStat : copy.now} · {copy.lineAt(leg.line)}</span>
            </span>
            <span className="num flex items-baseline gap-2 text-xs">
              {!done && <GapNote side={leg.side} line={leg.line} lv={lv} />}
              <span className={cn('rounded-sm border border-current px-1.5 text-2xs font-semibold uppercase tracking-wide', stateTone(lv.state))}>{stateWord(lv.state)}</span>
            </span>
          </span>
        ) : (
          <span className="flex flex-col items-end">
            <span className="num text-lg font-semibold leading-tight">{fmtChance(leg.win)}</span>
            <span className={cn('num text-xs', leg.edge > 0 ? 'text-teal' : 'text-muted')}>{copy.edge} {fmtEdge(leg.edge)}</span>
          </span>
        )}
      </span>
      {counted && <Meter have={lv.have!} line={leg.line} state={lv.state} />}
    </>
  )
  const cls = 'flex w-full flex-col rounded-sm px-3 py-2 text-left'
  return onOpen ? (
    <button type="button" data-flash={flash ?? undefined} onClick={onOpen} className={cn(cls, 'hover:bg-raised focus-visible:bg-raised')}>{body}</button>
  ) : (
    <div data-flash={flash ?? undefined} className={cls}>{body}</div>
  )
}

interface Props { game: Game; book: BookKey; state: 'pre' | 'live' | 'final' }

export function PickLines({ game, book, state }: Props) {
  const gb = game.books[book]
  const legs = picks(gb?.legs ?? [])
  const lines = gb?.lines?.length ? gb.lines : gb?.legs ?? []
  const [open, setOpen] = useState<Leg | null>(null)
  const title = state === 'final' ? copy.yourPicksFinal : state === 'live' ? copy.yourPicksLive : copy.yourPicks
  const rec = state === 'final' ? gb?.record : undefined
  return (
    <section aria-label={title} className="flex flex-col gap-1 px-3 pb-3">
      <h2 className="flex items-baseline gap-2 px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted">
        {title}
        <span className="num ml-auto normal-case tracking-normal">
          {rec ? (
            <>
              <span className="text-green">{copy.wonN(rec.won)}</span> · <span className={rec.lost ? 'text-red' : ''}>{copy.lostN(rec.lost)}</span>
              {rec.none > 0 && <> · {copy.noneN(rec.none)}</>}
            </>
          ) : legs.length || null}
        </span>
      </h2>
      {legs.length === 0 ? (
        <div className="px-3 py-2">
          <p className="text-sm">{copy.noPicks}</p>
          <p className="text-xs text-muted">{copy.noPicksHint}</p>
        </div>
      ) : (
        <ul aria-label={title} className="flex flex-col divide-y divide-line">
          {legs.map((l) => (
            <li key={`${l.player_id}-${l.stat}-${l.line}`}>
              <PickLine leg={l} tag={[roleFor(lines, l), l.team].filter(Boolean).join(' · ')} final={state === 'final'} onOpen={() => setOpen(l)} />
            </li>
          ))}
        </ul>
      )}
      <PickBrief leg={open} book={book} onClose={() => setOpen(null)} />
    </section>
  )
}
