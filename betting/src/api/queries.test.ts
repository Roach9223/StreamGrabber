import type { LivePayload } from './types'
import { LIVE } from '@/test/fixtures'
import { liveInterval, recordInterval } from './queries'

const live = LIVE as unknown as LivePayload
const quiet = { ...live, games: live.games.filter((g) => g.live?.state !== 'in') }

test('live polls every 2 s only while a game is in play and the page is on screen', () => {
  expect(liveInterval(live, true)).toBe(2000)
  expect(liveInterval(live, false)).toBe(60000)
  expect(liveInterval(quiet, true)).toBe(60000)
  expect(liveInterval(undefined, true)).toBe(60000)
})

test('the record is asked for every minute on the Record view and every five minutes elsewhere', () => {
  expect(recordInterval('record')).toBe(60000)
  expect(recordInterval('game')).toBe(300000)
  expect(recordInterval('week')).toBe(300000)
})
