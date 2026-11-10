import type { Leg, RecordPayload, RecordRow, Summary, Tier, TierKey, Tiers } from '@/api/types'

export type { TierKey }
export const TIER_KEYS: TierKey[] = ['safe', 'value', 'aggressive', 'payout']

// A category's parlays, best first. A game saved before Nov 9, 2026 holds one entry or null.
export function tierList(tiers: Tiers | undefined, key: TierKey): Tier[] {
  const got = tiers?.[key]
  return !got ? [] : Array.isArray(got) ? got : [got]
}

export const slipCount = (t: Tiers | undefined) => TIER_KEYS.reduce((n, k) => n + tierList(t, k).length, 0)

// "2026_09_BUF_MIN" reads "BUF at MIN".
export const gameTag = (gameId: string) => gameId.split('_').slice(2).join(' at ')

// Where a parlay stands from its legs alone: won when every leg is in, lost once the game is over
// with a leg missed, dead when a leg has missed and others still play, alive while none has.
export type ParlayState = 'open' | 'alive' | 'dead' | 'won' | 'lost'
export interface ParlayNow { state: ParlayState; won: number; lost: number; left: number; killer: Leg | null }

const SETTLED = ['won', 'lost', 'push']

export function parlayNow(tier: Tier): ParlayNow {
  const legs = tier.legs
  const won = legs.filter((l) => l.live?.state === 'won').length
  const missed = legs.filter((l) => l.live?.state === 'lost')
  const left = legs.filter((l) => !l.live || !SETTLED.includes(l.live.state)).length
  const started = legs.some((l) => l.live)
  const state: ParlayState = !started ? 'open' : missed.length ? (left ? 'dead' : 'lost') : left ? 'alive' : 'won'
  return { state, won, lost: missed.length, left, killer: missed[0] ?? null }
}

// How far a missed leg finished from its line, in the stat's own units.
export function missBy(leg: Leg): { over: boolean; by: number } | null {
  if (leg.live?.have == null) return null
  const over = leg.side === 'under'
  const by = Math.round(Math.abs(leg.live.have - leg.line) * 10) / 10
  return { over, by }
}

// A same-game parlay is graded with its game, a week parlay with its week.
export type ParlayKind = 'stack' | 'week'

// A category holds up to three parlays, so the record row is found by its legs.
const sameLegs = (r: RecordRow, tier: Tier) =>
  !r.picks || (r.picks.length === tier.legs.length && r.picks.every((p, i) => p.label === tier.legs[i].label && p.player === tier.legs[i].player))

// Units on one unit staked: the ledger's number when the parlay is graded there, else from the payout.
export function parlayUnits(tier: Tier, now: ParlayNow, record: RecordPayload | undefined, kind: ParlayKind, gameId: string | undefined, book: string, key: TierKey) {
  const row = record?.rows.find((r) => r.kind === kind && r.book === book && r.tier === key && (kind === 'week' || r.game_id === gameId) && sameLegs(r, tier))
  if (row?.units != null) return row.units
  if (now.state === 'won') return tier.top - 1
  if (now.state === 'lost') return (tier.mults?.[now.lost] ?? 0) - 1 // a flex entry still pays with a miss
  return null
}

export const tierRecord = (record: RecordPayload | undefined, book: string, key: TierKey, kind: ParlayKind = 'stack'): Summary | undefined =>
  record?.summary.find((s) => s.kind === kind && s.by === 'tier' && s.book === book && s.key === key)
