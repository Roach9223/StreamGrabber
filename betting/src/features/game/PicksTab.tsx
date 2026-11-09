import type { BookKey, Game, Tiers } from '@/api/types'
import { copy } from '@/copy'
import { PickLine } from '@/features/left/PickLines'
import { picks } from '@/lib/games'
import { roleFor } from '@/lib/slots'
import { nick } from '@/lib/teams'
import { Slip } from './Slip'

const TIERS = ['safe', 'value', 'aggressive'] as const

export function TierCards({ tiers }: { tiers: Tiers | undefined }) {
  if (!tiers) return null
  const have = TIERS.filter((k) => tiers[k])
  if (have.length === 0) return tiers.why ? <p className="text-sm text-muted">{tiers.why}</p> : null
  return (
    <div className="grid grid-cols-1 gap-3 @min-[900px]:grid-cols-3">
      {have.map((k) => <Slip key={k} title={copy.tiers[k]} tier={tiers[k]!} />)}
    </div>
  )
}

export function PicksTab({ game, book }: { game: Game; book: BookKey }) {
  const gb = game.books[book]
  const legs = picks(gb?.legs ?? [])
  const lines = gb?.lines ?? []
  const b = game.brief
  return (
    <div className="flex flex-col gap-6">
      <TierCards tiers={gb?.tiers} />
      {b && (
        <section aria-label={copy.brief} className="flex flex-col gap-3 rounded-md bg-panel p-4">
          <header className="flex items-baseline gap-3">
            <h3 className="font-semibold">{copy.brief}</h3>
            <span className="num text-sm text-muted">{b.line} · {copy.tabs.game.toLowerCase()} total {b.total}</span>
          </header>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {b.quarterbacks.map((q) => (
              <div key={q.team} className="flex items-baseline gap-2">
                <dt className="num text-xs text-muted">{nick(q.team)} QB</dt>
                <dd>{q.name}{q.new && <span className="ml-2 text-xs text-amber">{copy.newStarter}</span>}</dd>
              </div>
            ))}
          </dl>
          {b.reads.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm text-muted">
              {b.reads.map((r) => <li key={r.text}><span className="num text-dim">{r.team} {r.slot} </span>{r.text}</li>)}
            </ul>
          )}
        </section>
      )}
      {/* The left column lists these already, so they close the tab rather than open it. */}
      {legs.length > 0 && (
        <ul aria-label={copy.picks} className="grid grid-cols-1 gap-x-6 @min-[900px]:grid-cols-2">
          {legs.map((l) => (
            <li key={`${l.player_id}-${l.stat}-${l.line}`}><PickLine leg={l} role={roleFor(lines, l)} /></li>
          ))}
        </ul>
      )}
    </div>
  )
}
