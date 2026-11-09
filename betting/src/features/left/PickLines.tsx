import { useState } from 'react'
import type { BookKey, Game, Leg } from '@/api/types'
import { copy } from '@/copy'
import { fmtChance, fmtEdge, fmtLine, fmtPrice } from '@/lib/format'
import { picks } from '@/lib/games'
import { roleFor } from '@/lib/slots'
import { cn } from '@/lib/utils'
import { PickBrief } from './PickBrief'

interface Props { game: Game; book: BookKey }

// A pick reads like a broadcast lower third: who and what on the first line, the numbers on the second.
export function PickLine({ leg, role, onOpen, children }: { leg: Leg; role: string | null; onOpen?: () => void; children?: React.ReactNode }) {
  const body = (
    <>
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="truncate font-semibold">{leg.player}</span>
        {role && <span className="num shrink-0 text-xs text-muted">{role}</span>}
        <span className="num ml-auto shrink-0 text-sm text-muted">{fmtPrice(leg.price)}</span>
      </span>
      <span className="flex items-baseline gap-2 text-sm">
        <span className="truncate text-muted">{leg.label}</span>
        {leg.pred != null && <span className="num shrink-0 text-muted">{copy.weSay} {fmtLine(leg.pred, 1)}</span>}
        <span className="num ml-auto shrink-0">{fmtChance(leg.win)}</span>
        <span className={cn('num w-11 shrink-0 text-right font-semibold', leg.edge > 0 ? 'text-green' : 'text-muted')}>{fmtEdge(leg.edge)}</span>
      </span>
      {children}
    </>
  )
  const cls = 'flex w-full flex-col gap-0.5 rounded-sm px-3 py-2 text-left'
  return onOpen ? (
    <button type="button" onClick={onOpen} className={cn(cls, 'hover:bg-raised focus-visible:bg-raised')}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function PickLines({ game, book }: Props) {
  const gb = game.books[book]
  const legs = picks(gb?.legs ?? [])
  const lines = gb?.lines ?? []
  const [open, setOpen] = useState<Leg | null>(null)
  return (
    <section aria-label={copy.picks} className="flex flex-col gap-2 p-3">
      <h2 className="px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted">{copy.picks}</h2>
      {legs.length === 0 ? (
        <div className="px-3 py-2">
          <p className="text-sm">{copy.noPicks}</p>
          <p className="text-xs text-muted">{copy.noPicksHint}</p>
        </div>
      ) : (
        <ul aria-label={copy.picks} className="flex flex-col">
          {legs.map((l) => (
            <li key={`${l.player_id}-${l.stat}-${l.line}`}>
              <PickLine leg={l} role={roleFor(lines, l)} onOpen={() => setOpen(l)} />
            </li>
          ))}
        </ul>
      )}
      <PickBrief leg={open} book={book} onClose={() => setOpen(null)} />
    </section>
  )
}
