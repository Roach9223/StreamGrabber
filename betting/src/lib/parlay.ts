import type { Leg, RecordPayload, Summary, Tier } from '@/api/types'

export type TierKey = 'safe' | 'value' | 'aggressive'
export const TIER_KEYS: TierKey[] = ['safe', 'value', 'aggressive']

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

// Units on one unit staked: the ledger's number when the game is graded there, else from the payout.
export function parlayUnits(tier: Tier, now: ParlayNow, record: RecordPayload | undefined, gameId: string, book: string, key: TierKey) {
  const row = record?.rows.find((r) => r.kind === 'stack' && r.game_id === gameId && r.book === book && r.tier === key)
  if (row?.units != null) return row.units
  if (now.state === 'won') return tier.top - 1
  if (now.state === 'lost') return -1
  return null
}

export const tierRecord = (record: RecordPayload | undefined, book: string, key: TierKey): Summary | undefined =>
  record?.summary.find((s) => s.kind === 'stack' && s.by === 'tier' && s.book === book && s.key === key)
