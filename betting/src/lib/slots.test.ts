import { BOARD } from '@/test/fixtures'
import type { Board, Line } from '@/api/types'
import { orderSlots, roleOf } from './slots'

const board = BOARD as unknown as Board
const tbchi = board.games.find((g) => g.game_id.endsWith('TB_CHI'))!
const lines = tbchi.books.draftkings.lines

test('slots are labelled by position order and the biggest line when shares are unknown', () => {
  const tb = orderSlots(lines.filter((l) => l.team === 'TB'))
  const labels = tb.starters.map((s) => `${s.slot} ${s.player}`)
  expect(labels[0]).toBe('QB1 Baker Mayfield')
  expect(labels).toContain('RB1 Bucky Irving')
  expect(labels).toContain('RB2 Kenny Gainwell')
  expect(labels.find((l) => l.startsWith('WR1'))).toBe('WR1 Emeka Egbuka')
  expect(tb.alsoPriced.map((s) => s.player)).toContain('Sean Tucker')
})

test('a slot holds every line of its player', () => {
  const tb = orderSlots(lines.filter((l) => l.team === 'TB'))
  const irving = tb.starters.find((s) => s.player === 'Bucky Irving')!
  expect(irving.lines.map((l) => l.stat).sort()).toEqual(['anytime_td', 'rec_yds', 'receptions', 'rush_attempts', 'rush_yds'])
})

test('snap share outranks the biggest line when it is known', () => {
  const withShare = lines.filter((l) => l.team === 'TB' && l.position === 'RB').map((l) => ({ ...l, share: l.player === 'Kenny Gainwell' ? 0.6 : 0.3 }))
  const tb = orderSlots(withShare)
  expect(tb.starters[0].player).toBe('Kenny Gainwell')
  expect(tb.starters[0].slot).toBe('RB1')
})

test('a position filter keeps everyone at that position', () => {
  const wr = orderSlots(lines.filter((l) => l.team === 'CHI'), 'WR')
  expect(wr.starters.every((s) => s.position === 'WR')).toBe(true)
  expect(wr.starters.length + wr.alsoPriced.length).toBe(5)
})

test('roleOf names a player from his team slots', () => {
  const chi = orderSlots(lines.filter((l) => l.team === 'CHI'))
  expect(roleOf(chi, 'Colston Loveland')).toBe('TE1')
  expect(roleOf(chi, 'Nobody')).toBe('')
})

test('empty lines give empty slots', () => {
  expect(orderSlots([] as Line[])).toEqual({ starters: [], alsoPriced: [] })
})
