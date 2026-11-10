import type { BookKey, Game, RecordPayload, Tier, Tiers } from '@/api/types'
import { copy } from '@/copy'
import { stateTone } from '@/features/left/PickLines'
import { fmtChance } from '@/lib/format'
import { TIER_KEYS, gameTag, missBy, parlayNow, parlayUnits, slipCount, tierList, tierRecord, type ParlayKind, type ParlayNow, type TierKey } from '@/lib/parlay'
import { cn } from '@/lib/utils'

const pct0 = (v: number) => `${Math.round(v * 100)}%`
const units = (u: number, d = 2) => `${u >= 0 ? '+' : ''}${u.toFixed(d)}`
const BADGE = 'rounded-sm border border-current px-1.5 text-2xs font-semibold uppercase tracking-wide'
const TAG = 'num rounded-sm bg-raised px-1.5 text-2xs font-medium text-muted'

// The book's parlays this season, a tile per category: how often each has come in and what it has cost.
// kind is 'stack' for same-game parlays and 'week' for the week's. A category with nothing graded reads 0 - 0.
export function ParlayRecord({ record, book, kind = 'stack' }: { record: RecordPayload | undefined; book: BookKey; kind?: ParlayKind }) {
  const rows = TIER_KEYS.map((k) => ({ k, r: tierRecord(record, book, k, kind) }))
  if (rows.every(({ r }) => !r)) return null
  const title = kind === 'week' ? copy.weekSeason(copy.books[book]) : copy.parlaySeason(copy.books[book])
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{title}</h3>
      <ul className="grid grid-cols-2 gap-2.5 @min-[1100px]:grid-cols-4">
        {rows.map(({ k, r }) => (
          <li key={k} className="flex flex-col rounded-md bg-panel px-3.5 py-2.5">
            <span className="text-xs text-muted">{copy.tiers[k]}</span>
            <span className="num flex flex-wrap items-baseline gap-x-2">
              <span className="text-xl font-semibold">{r?.won ?? 0} - {r?.lost ?? 0}</span>
              {r?.units != null && <span className={r.units >= 0 ? 'text-green' : 'text-red'}>{copy.unitsWord(units(r.units, 1))}</span>}
            </span>
            {r && r.rate != null && <span className="num text-xs text-dim">{copy.hitSaid(pct0(r.rate), pct0(r.said))}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

// How a parlay stands, on the right of its head: expected return before it starts, Alive or Dead in play, units and Won or Lost after.
export function ParlayState({ tier, now, u }: { tier: Tier; now: ParlayNow; u: number | null }) {
  const done = now.state === 'won' || now.state === 'lost'
  return (
    <span className="ml-auto flex items-baseline gap-2.5">
      {done && u != null && <span className={cn('num font-semibold', u >= 0 ? 'text-green' : 'text-red')}>{copy.unitsWord(units(u))}</span>}
      {done && <span className={cn(BADGE, now.state === 'won' ? 'text-green' : 'text-red')}>{now.state === 'won' ? 'Won' : 'Lost'}</span>}
      {now.state === 'alive' && <span className={cn(BADGE, 'text-green')}>{copy.alive}</span>}
      {now.state === 'dead' && <span className={cn(BADGE, 'text-red')}>{copy.dead}</span>}
      {now.state === 'open' && <span className="num text-sm text-teal">{copy.expected(`+${(tier.ev * 100).toFixed(1)}%`)}</span>}
    </span>
  )
}

export function LegDots({ tier }: { tier: Tier }) {
  return (
    <span className="inline-flex gap-[3px]" aria-hidden>
      {tier.legs.map((l, i) => (
        <span key={i} className={cn('h-1.5 w-3.5 rounded-sm', l.live?.state === 'won' ? 'bg-green' : l.live?.state === 'lost' ? 'bg-red' : 'bg-line-strong')} />
      ))}
    </span>
  )
}

interface CardProps {
  tier: Tier
  tierKey: TierKey
  rank: number // 1 is the best of its category
  kind?: ParlayKind
  gameId?: string
  book: BookKey
  record: RecordPayload | undefined
  tagged?: boolean // name the game or games, for a list that spans the week
  bare?: boolean // legs only, under a line that already says what it is and how it stands
}

// One parlay as one card: what it is, how it stands or ended, then every leg with its number.
export function ParlayCard({ tier, tierKey, rank, kind = 'stack', gameId, book, record, tagged, bare }: CardProps) {
  const now = parlayNow(tier)
  const n = tier.legs.length
  const done = now.state === 'won' || now.state === 'lost'
  const u = parlayUnits(tier, now, record, kind, gameId, book, tierKey)
  const k = now.killer ? missBy(now.killer) : null
  const games = tagged ? tier.games ?? [...new Set(tier.legs.map((l) => l.game_id))] : []
  return (
    <section aria-label={copy.tierN(copy.tiers[tierKey], rank)} className={cn('@container flex flex-col gap-2 rounded-md bg-panel px-4', bare ? 'pb-3' : 'py-3.5')}>
      {!bare && (
        <header className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <h4 className="text-md font-semibold">{tier.kind}</h4>
          {games.map((g) => <span key={g} className={TAG}>{gameTag(g)}</span>)}
          <span className="num text-sm text-muted">{copy.pays(tier.pays)} · {copy.toHit(fmtChance(tier.chance))}</span>
          <ParlayState tier={tier} now={now} u={u} />
        </header>
      )}
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
        {now.state !== 'open' && !bare && <LegDots tier={tier} />}
        <span>
          {done && copy.legsHit(now.won, n)}
          {done && now.lost === 1 && ` · ${copy.oneAway}`}
          {done && now.lost > 1 && ` · ${copy.legsMissed(now.lost)}`}
          {now.state === 'alive' && copy.stillNeeded(now.left, n)}
          {now.state === 'dead' && now.killer && copy.killedBy(now.killer.player, k ? k.over : true)}
          {now.state === 'open' && (tier.need ?? tier.terms)}
          {bare && ` · ${copy.toHit(fmtChance(tier.chance))}`}
        </span>
      </p>
      <ul className="flex flex-col text-sm">
        {tier.legs.map((l) => {
          const st = l.live?.state
          const m = st === 'lost' ? missBy(l) : null
          return (
            <li key={`${l.game_id}-${l.player_id}-${l.stat}-${l.line}`} className="flex flex-wrap items-baseline gap-x-3 border-t border-line py-1.5">
              {/* a graded leg in a narrow card takes two lines: the pick, then its numbers */}
              <span className={cn('flex min-w-0 flex-1 items-baseline gap-3', now.state !== 'open' && 'basis-full @min-[520px]:basis-0')}>
                <span className={cn('w-3 shrink-0', stateTone(st))} aria-hidden>{st === 'won' ? '✓' : st === 'lost' ? '✗' : '·'}</span>
                <span className="min-w-0 truncate"><span className="font-semibold">{l.player}</span> <span className="text-muted">{l.label}</span></span>
              </span>
              <span className="num ml-auto shrink-0 text-muted">{copy.legChance(fmtChance(l.win))}</span>
              {l.live?.have != null && (
                <span className="num w-16 shrink-0 text-right">
                  <span className="font-semibold">{l.live.have}</span> <span className="text-xs text-muted">{done ? copy.finalStat : copy.now}</span>
                </span>
              )}
              {st && now.state !== 'open' && <span className={cn('w-40 shrink-0 text-right', stateTone(st))}>{st === 'won' ? copy.legHit : m ? copy.legMissed(m.over, m.by) : ''}</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface SectionsProps { tiers: Tiers | undefined; kind?: ParlayKind; gameId?: string; book: BookKey; record: RecordPayload | undefined; tagged?: boolean }

// The four categories in order, each with its definition in one line and up to three parlays, best first.
// An empty category says why in the engine's words.
export function TierSections({ tiers, kind, gameId, book, record, tagged }: SectionsProps) {
  if (!tiers || slipCount(tiers) === 0) return null
  // A game saved before Nov 9, 2026 holds one parlay a category, picked under the rules of the time.
  // Today's definitions would be wrong over those, so they are left off and the page says so once.
  const old = TIER_KEYS.some((k) => tiers[k] && !Array.isArray(tiers[k]))
  return (
    <div className="flex flex-col gap-5">
      {old && <p className="text-sm text-muted">{copy.oldRules}</p>}
      {TIER_KEYS.map((k) => {
        const list = tierList(tiers, k)
        if (old && list.length === 0) return null
        return (
          <section key={k} aria-label={copy.tiers[k]} className="flex flex-col gap-2">
            <header className="flex flex-wrap items-baseline gap-x-3">
              <h3 className="text-md font-semibold">{copy.tiers[k]}</h3>
              {!old && <p className="text-sm text-muted">{copy.tierDef[k]}</p>}
            </header>
            {list.length === 0 ? (
              <p className="rounded-md border border-line px-4 py-2.5 text-sm text-muted">{tiers.empty?.[k] ?? copy.noneInTier}</p>
            ) : (
              <div className="grid grid-cols-1 items-start gap-2.5 @min-[900px]:grid-cols-2 @min-[1700px]:grid-cols-3">
                {list.map((t, i) => (
                  <ParlayCard key={i} tier={t} tierKey={k} rank={i + 1} kind={kind} gameId={gameId} book={book} record={record} tagged={tagged} />
                ))}
              </div>
            )}
          </section>
        )
      })}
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
  const tiers = game.books[book]?.tiers
  return (
    <div className="flex flex-col gap-4">
      <ParlayRecord record={record} book={book} />
      {slipCount(tiers) > 0 && <p className="text-sm text-muted">{copy.parlayRule}</p>}
      <NoParlay tiers={tiers} book={book} />
      <TierSections tiers={tiers} gameId={game.game_id} book={book} record={record} />
    </div>
  )
}
