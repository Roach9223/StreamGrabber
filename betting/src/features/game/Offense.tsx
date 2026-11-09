import type { BookKey, Game, Line, Position } from '@/api/types'
import { copy } from '@/copy'
import { orderSlots, type Slot as SlotT } from '@/lib/slots'
import { nick, teamColor } from '@/lib/teams'
import { LineCell } from './LineCell'

interface Props { game: Game; team: string; lines: Line[]; all: Line[]; book: BookKey; pos: 'all' | Position; final?: boolean }

const pct = (v: number | null | undefined) => (v == null ? '' : `${Math.round(v * 100)}%`)

// One offense as a depth chart: who starts by snap share and what each man is priced at.
// Away on the left, home on the right, the way a broadcast frames it. `lines` is what to show,
// `all` is every priced line, so a role holds when the board is cut down to edges.
export function Offense({ game, team, lines, all, book, pos, final }: Props) {
  const c = teamColor(team)
  const slots = orderSlots(all.filter((l) => l.team === team), pos === 'all' ? undefined : pos)
  const keep = new Set(lines)
  const cut = (list: SlotT[]) => list.map((s) => ({ ...s, lines: s.lines.filter((l) => keep.has(l)) })).filter((s) => s.lines.length > 0)
  const starters = cut(slots.starters), also = cut(slots.alsoPriced)
  const out = game.out?.[team]
  const name = nick(team)
  const list = pos === 'all' ? starters : [...starters, ...also]
  return (
    <section aria-label={copy.offense(name)} className="flex min-w-0 flex-col gap-3">
      <header className="flex flex-col gap-1.5">
        <div className="bar-in h-1.5 rounded-sm" style={{ background: c.bg }} aria-hidden />
        <div className="flex items-baseline gap-2">
          <h3 className="text-base font-semibold">{name}</h3>
          {out && out.load_off >= 0.05 && <span className="num ml-auto text-xs text-muted">{copy.outLoad(out.load_off.toFixed(1))}</span>}
        </div>
      </header>
      {list.length === 0 && also.length === 0 ? (
        <p className="text-sm text-muted">{copy.noLinesHere}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((s) => <Slot key={s.playerId} slot={s} book={book} final={final} />)}
        </ul>
      )}
      {pos === 'all' && also.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.alsoPriced}</h4>
          <ul className="flex flex-col gap-3">
            {also.map((s) => <Slot key={s.playerId} slot={s} book={book} final={final} />)}
          </ul>
        </div>
      )}
    </section>
  )
}

function Slot({ slot, book, final }: { slot: SlotT; book: BookKey; final?: boolean }) {
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        <span className="num w-9 shrink-0 text-xs font-semibold text-muted">{slot.slot}</span>
        <span className="truncate font-medium">{slot.player}</span>
        {slot.share != null && <span className="num ml-auto text-xs text-dim">{copy.ofSnaps(pct(slot.share))}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5 pl-11">
        {slot.lines.map((l) => <LineCell key={`${l.stat}-${l.line}`} line={l} book={book} final={final} />)}
      </div>
    </li>
  )
}
