import type { BookKey, Game, RecordPayload, Tier, Tiers } from '@/api/types'
import { copy } from '@/copy'
import { stateTone } from '@/features/left/PickLines'
import { fmtChance } from '@/lib/format'
import { TIER_KEYS, missBy, parlayNow, parlayUnits, tierRecord, type TierKey } from '@/lib/parlay'
import { cn } from '@/lib/utils'

export const slipCount = (t: Tiers | undefined) => (t ? TIER_KEYS.filter((k) => t[k]).length : 0)

const pct0 = (v: number) => `${Math.round(v * 100)}%`
const units = (u: number, d = 2) => `${u >= 0 ? '+' : ''}${u.toFixed(d)}`
const BADGE = 'rounded-sm border border-current px-1.5 text-2xs font-semibold uppercase tracking-wide'

// The book's same-game parlays this season, a tile per tier: how often each has come in and what it has cost.
export function ParlayRecord({ record, book }: { record: RecordPayload | undefined; book: BookKey }) {
  const rows = TIER_KEYS.flatMap((k) => {
    const r = tierRecord(record, book, k)
    return r ? [{ k, r }] : []
  })
  if (rows.length === 0) return null
  const title = copy.parlaySeason(copy.books[book])
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{title}</h3>
      <ul className="grid grid-cols-1 gap-2.5 @min-[700px]:grid-cols-3">
        {rows.map(({ k, r }) => (
          <li key={k} className="flex flex-col rounded-md bg-panel px-3.5 py-2.5">
            <span className="text-xs text-muted">{copy.tiers[k]}</span>
            <span className="num flex items-baseline gap-2">
              <span className="text-xl font-semibold">{r.won} - {r.lost}</span>
              {r.units != null && <span className={r.units >= 0 ? 'text-green' : 'text-red'}>{copy.unitsWord(units(r.units, 1))}</span>}
            </span>
            <span className="num text-xs text-dim">{copy.hitSaid(pct0(r.rate), pct0(r.said))}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface CardProps { tier: Tier; tierKey: TierKey; gameId?: string; book: BookKey; record: RecordPayload | undefined }

// One parlay as one card: what it is, how it stands or ended, then every leg with its number.
export function ParlayCard({ tier, tierKey, gameId, book, record }: CardProps) {
  const now = parlayNow(tier)
  const n = tier.legs.length
  const done = now.state === 'won' || now.state === 'lost'
  const u = gameId ? parlayUnits(tier, now, record, gameId, book, tierKey) : null
  const season = tierRecord(record, book, tierKey)
  const k = now.killer ? missBy(now.killer) : null
  return (
    <section aria-label={copy.tiers[tierKey]} className="flex flex-col gap-2 rounded-md bg-panel px-4 py-3.5">
      <header className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h4 className="text-md font-semibold">{copy.tiers[tierKey]}</h4>
        <span className="text-sm text-muted">{tier.kind}</span>
        <span className="num text-sm text-muted">{copy.pays(tier.pays)} · {copy.toHit(fmtChance(tier.chance))}</span>
        <span className="ml-auto flex items-baseline gap-2.5">
          {done && u != null && <span className={cn('num font-semibold', u >= 0 ? 'text-green' : 'text-red')}>{copy.unitsWord(units(u))}</span>}
          {done && <span className={cn(BADGE, now.state === 'won' ? 'text-green' : 'text-red')}>{now.state === 'won' ? 'Won' : 'Lost'}</span>}
          {now.state === 'alive' && <span className={cn(BADGE, 'text-green')}>{copy.alive}</span>}
          {now.state === 'dead' && <span className={cn(BADGE, 'text-red')}>{copy.dead}</span>}
          {now.state === 'open' && <span className="num text-sm text-teal">{copy.expected(`+${(tier.ev * 100).toFixed(1)}%`)}</span>}
        </span>
      </header>
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
        {now.state !== 'open' && (
          <span className="inline-flex gap-[3px]" aria-hidden>
            {tier.legs.map((l, i) => (
              <span key={i} className={cn('h-1.5 w-3.5 rounded-sm', l.live?.state === 'won' ? 'bg-green' : l.live?.state === 'lost' ? 'bg-red' : 'bg-line-strong')} />
            ))}
          </span>
        )}
        <span>
          {done && copy.legsHit(now.won, n)}
          {done && now.lost === 1 && ` · ${copy.oneAway}`}
          {done && now.lost > 1 && ` · ${copy.legsMissed(now.lost)}`}
          {now.state === 'alive' && copy.stillNeeded(now.left, n)}
          {now.state === 'dead' && now.killer && copy.killedBy(now.killer.player, k ? k.over : true)}
          {now.state === 'open' && tier.need}
        </span>
        {season && !done && <span className="num ml-auto text-xs text-dim">{copy.tierSoFar(season.won, season.lost)}</span>}
      </p>
      <ul className="flex flex-col text-sm">
        {tier.legs.map((l) => {
          const st = l.live?.state
          const m = st === 'lost' ? missBy(l) : null
          return (
            <li key={`${l.game_id}-${l.player_id}-${l.stat}-${l.line}`} className="flex items-baseline gap-3 border-t border-line py-1.5">
              <span className={cn('w-3 shrink-0', stateTone(st))} aria-hidden>{st === 'won' ? '✓' : st === 'lost' ? '✗' : '·'}</span>
              <span className="min-w-0 truncate"><span className="font-semibold">{l.player}</span> <span className="text-muted">{l.label}</span></span>
              <span className="num ml-auto shrink-0 text-muted">{copy.legChance(fmtChance(l.win))}</span>
              {l.live?.have != null && (
                <span className="num w-16 shrink-0 text-right">
                  <span className="font-semibold">{l.live.have}</span> <span className="text-xs text-muted">{done ? copy.finalStat : copy.now}</span>
                </span>
              )}
              {st && <span className={cn('w-40 shrink-0 text-right', stateTone(st))}>{st === 'won' ? copy.legHit : m ? copy.legMissed(m.over, m.by) : ''}</span>}
            </li>
          )
        })}
      </ul>
      {now.state === 'open' && (tier.because || tier.against) && (
        <p className="text-xs text-muted">
          {tier.because && <><span className="font-medium text-ink">{copy.because}. </span>{tier.because} </>}
          {tier.against && <><span className="font-medium text-ink">{copy.against}. </span>{tier.against}</>}
        </p>
      )}
    </section>
  )
}

export function TierCards({ tiers, gameId, book, record }: { tiers: Tiers | undefined; gameId?: string; book: BookKey; record: RecordPayload | undefined }) {
  if (!tiers) return null
  return (
    <div className="grid grid-cols-1 items-start gap-2.5 @min-[1700px]:grid-cols-3">
      {TIER_KEYS.filter((k) => tiers[k]).map((k) => <ParlayCard key={k} tier={tiers[k]!} tierKey={k} gameId={gameId} book={book} record={record} />)}
    </div>
  )
}

// No parlay at this book: say so and say why, in the engine's own words.
export function NoParlay({ tiers, book }: { tiers: Tiers | undefined; book: BookKey }) {
  if (slipCount(tiers) > 0) return null
  return (
    <div className="rounded-md bg-panel px-4 py-3.5">
      <p className="font-semibold">{copy.noParlay(copy.books[book])}</p>
      {tiers?.why && <p className="text-sm text-muted">{tiers.why}</p>}
    </div>
  )
}

export function ParlaysTab({ game, book, record }: { game: Game; book: BookKey; record: RecordPayload | undefined }) {
  return (
    <div className="flex flex-col gap-4">
      <ParlayRecord record={record} book={book} />
      <NoParlay tiers={game.books[book]?.tiers} book={book} />
      <TierCards tiers={game.books[book]?.tiers} gameId={game.game_id} book={book} record={record} />
    </div>
  )
}
