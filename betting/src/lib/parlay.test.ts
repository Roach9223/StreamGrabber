import { describe, expect, it } from 'vitest'
import type { Leg, RecordPayload, Tier, Tiers } from '@/api/types'
import { gameTag, missBy, parlayNow, parlayUnits, slipCount, tierList } from './parlay'
import { parseRead } from './reads'

const leg = (state?: string, have = 0, side = 'under', line = 2.5) =>
  ({ player: 'A', side, line, live: state ? { have, state, pace: null } : undefined }) as unknown as Leg
const tier = (...legs: Leg[]) => ({ legs, top: 3.2 }) as unknown as Tier

describe('parlayNow', () => {
  it('is open before any leg has a count', () => expect(parlayNow(tier(leg(), leg())).state).toBe('open'))
  it('is alive while no leg has missed', () => {
    const n = parlayNow(tier(leg('won'), leg('ahead'), leg('behind')))
    expect(n).toMatchObject({ state: 'alive', won: 1, left: 2 })
  })
  it('is dead once a leg misses with others still playing, and names the leg', () => {
    const dead = leg('lost', 4)
    const n = parlayNow(tier(leg('ahead'), dead))
    expect(n.state).toBe('dead')
    expect(n.killer).toBe(dead)
  })
  it('is lost when settled with a miss and won when every leg is in', () => {
    expect(parlayNow(tier(leg('won'), leg('lost', 4))).state).toBe('lost')
    expect(parlayNow(tier(leg('won'), leg('won'))).state).toBe('won')
  })
})

describe('missBy', () => {
  it('an under that went over', () => expect(missBy(leg('lost', 4, 'under', 2.5))).toEqual({ over: true, by: 1.5 }))
  it('an over that fell short', () => expect(missBy(leg('lost', 38, 'over', 49.5))).toEqual({ over: false, by: 11.5 }))
})

describe('parseRead', () => {
  it('splits the engine sentence into a row', () => {
    expect(parseRead('Opposite ends: expected points added a dropback. BUF +0.28 (rank 2), against MIN -0.21 (rank 32).')).toEqual({
      what: 'Expected points added a dropback', team: 'BUF', value: '+0.28', rank: 2, vsTeam: 'MIN', vsValue: '-0.21', vsRank: 32,
    })
  })
  it('keeps a sentence with dots inside it', () => {
    expect(parseRead('Opposite ends: trips inside the 20 ending in a touchdown. BUF 74% (rank 2), against MIN 31% (rank 32).')?.value).toBe('74%')
  })
  it('gives null for any other wording', () => expect(parseRead('Something else entirely.')).toBeNull())
})

describe('a category', () => {
  const one = tier(leg(), leg())
  it('is a list, also when a game was saved with one entry or none', () => {
    const old = { safe: one, value: null, aggressive: null, why: null } as Tiers
    expect(tierList(old, 'safe')).toEqual([one])
    expect(tierList(old, 'value')).toEqual([])
    expect(tierList(old, 'payout')).toEqual([])
    expect(tierList(undefined, 'safe')).toEqual([])
    expect(slipCount({ safe: [one, one], value: [], aggressive: [one], payout: [one], why: null })).toBe(4)
  })
  it('names a game from its id', () => expect(gameTag('2026_09_BUF_MIN')).toBe('BUF at MIN'))
})

describe('parlayUnits', () => {
  const a = { ...leg('won'), label: 'Under 2.5', player: 'A' } as Leg
  const b = { ...leg('lost', 4), label: 'Over 1.5', player: 'B' } as Leg
  const row = (units: number, picks: Leg[], more = {}) =>
    ({ kind: 'stack', game_id: 'g', book: 'draftkings', tier: 'safe', units, picks: picks.map((p) => ({ player: p.player, label: p.label, state: 'won' })), ...more })
  const record = { rows: [row(-1, [a, a]), row(2.2, [a, b]), row(5, [a, b], { kind: 'week', game_id: 'week' })], summary: [] } as unknown as RecordPayload
  it('takes the record row with the same legs, since a category holds several', () => {
    const t = tier(a, b)
    expect(parlayUnits(t, parlayNow(t), record, 'stack', 'g', 'draftkings', 'safe')).toBe(2.2)
    expect(parlayUnits(t, parlayNow(t), record, 'week', undefined, 'draftkings', 'safe')).toBe(5)
  })
  it('pays a flex entry what one miss pays when the record has no row yet', () => {
    const t = { ...tier(a, b), mults: [6, 1.5] } as Tier
    expect(parlayUnits(t, parlayNow(t), undefined, 'week', undefined, 'underdog', 'value')).toBe(0.5)
    expect(parlayUnits(tier(a, b), parlayNow(tier(a, b)), undefined, 'week', undefined, 'underdog', 'value')).toBe(-1)
  })
})
