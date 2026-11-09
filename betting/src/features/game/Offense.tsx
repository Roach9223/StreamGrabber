import type { BookKey, Game, Line, Position } from '@/api/types'
import { copy } from '@/copy'
import { orderSlots, type Slot as SlotT } from '@/lib/slots'
import { nick, teamColor } from '@/lib/teams'
import { LineCell } from './LineCell'

interface Props { game: Game; team: string; lines: Line[]; book: BookKey; pos: 'all' | Position; home: boolean }

const pct = (v: number | null | undefined) => (v == null ? '' : `${Math.round(v * 100)}%`)

// One offense as a depth chart: who starts by snap share, what each man is priced at, and the
// defense he faces. Away on the left, home on the right, the way a broadcast frames it.
export function Offense({ game, team, lines, book, pos, home }: Props) {
  const c = teamColor(team)
  const mine = lines.filter((l) => l.team === team)
  const slots = orderSlots(mine, pos === 'all' ? undefined : pos)
  const qb = game.brief?.quarterbacks.find((q) => q.team === team)
  const reads = (game.brief?.reads ?? []).filter((r) => r.team === team && (pos === 'all' || r.slot === pos))
  const out = game.out?.[team]
  const opp = team === game.brief?.home ? game.brief?.away : game.brief?.home
  const oppOut = opp ? game.out?.[opp] : undefined
  const name = nick(team)
  const list = pos === 'all' ? slots.starters : [...slots.starters, ...slots.alsoPriced]
  return (
    <section aria-label={copy.offense(name)} className="flex min-w-0 flex-col gap-3">
      <header className="flex flex-col gap-1.5">
        <div className="bar-in h-1.5 rounded-sm" style={{ background: c.bg }} aria-hidden />
        <div className="flex items-baseline gap-2">
          <h3 className="text-base font-semibold">{name}</h3>
          <span className="text-xs text-muted">{home ? copy.homeWord : copy.awayWord}</span>
          {out && out.load_off > 0 && <span className="ml-auto text-xs text-muted">{copy.outLoad(pct(out.load_off))}</span>}
        </div>
        {qb && (
          <p className="text-sm">
            <span className="num text-xs text-muted">QB </span>{qb.name}
            {qb.new && <span className="ml-2 text-xs text-amber">{copy.newStarter}</span>}
          </p>
        )}
        {reads.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs text-muted">
            {reads.map((r) => <li key={r.text}><span className="num text-dim">{r.slot} </span>{r.text}</li>)}
          </ul>
        )}
      </header>
      {mine.length === 0 ? (
        <p className="text-sm text-muted">{copy.noLinesHere}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((s) => <Slot key={s.playerId} slot={s} book={book} />)}
        </ul>
      )}
      {pos === 'all' && slots.alsoPriced.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.alsoPriced}</h4>
          <ul className="flex flex-col gap-3">
            {slots.alsoPriced.map((s) => <Slot key={s.playerId} slot={s} book={book} />)}
          </ul>
        </div>
      )}
      {opp && (
        <footer className="flex flex-col gap-1 border-t border-line pt-3 text-xs text-muted">
          <p>{copy.facing(nick(opp))}{oppOut && oppOut.load_def > 0 ? `, ${copy.defOut(pct(oppOut.load_def))}` : ''}</p>
          {oppOut && oppOut.regulars.length > 0 && (
            <p>{oppOut.regulars.map((r) => `${r.name} (${r.position})`).join(', ')}</p>
          )}
        </footer>
      )}
    </section>
  )
}

function Slot({ slot, book }: { slot: SlotT; book: BookKey }) {
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        <span className="num w-9 shrink-0 text-xs font-semibold text-muted">{slot.slot}</span>
        <span className="truncate font-medium">{slot.player}</span>
        {slot.share != null && <span className="num ml-auto text-xs text-dim">{pct(slot.share)} snaps</span>}
      </div>
      <div className="flex flex-wrap gap-1.5 pl-11">
        {slot.lines.map((l) => <LineCell key={`${l.stat}-${l.line}`} line={l} book={book} />)}
      </div>
    </li>
  )
}
