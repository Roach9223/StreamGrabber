import { describe, expect, it } from 'vitest'
import type { Leg, Tier } from '@/api/types'
import { missBy, parlayNow } from './parlay'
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
