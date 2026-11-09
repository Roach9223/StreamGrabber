import { fmtPrice, fmtChance, fmtEdge, fmtLine, fmtUnits, fmtClock, fmtAge } from './format'

test('a missing price is empty, never null', () => {
  expect(fmtPrice(null)).toBe('')
})

test('american prices carry their sign', () => {
  expect(fmtPrice(143)).toBe('+143')
  expect(fmtPrice(-108)).toBe('-108')
  expect(fmtPrice(100)).toBe('+100')
})

test('chances are one decimal percent', () => {
  expect(fmtChance(0.4361)).toBe('43.6%')
  expect(fmtChance(0.7)).toBe('70.0%')
})

test('edges are signed points with one decimal', () => {
  expect(fmtEdge(0.0601)).toBe('+6.0')
  expect(fmtEdge(-0.0356)).toBe('-3.6')
})

test('lines keep their half, predictions round to one decimal', () => {
  expect(fmtLine(1.5)).toBe('1.5')
  expect(fmtLine(213.5)).toBe('213.5')
  expect(fmtLine(222.14, 1)).toBe('222.1')
})

test('units are signed with two decimals and empty when unknown', () => {
  expect(fmtUnits(4.3512)).toBe('+4.35')
  expect(fmtUnits(-8)).toBe('-8.00')
  expect(fmtUnits(null)).toBe('')
})

test('kickoff clock reads in local time without seconds', () => {
  const s = fmtClock('2026-11-09T01:20:00+00:00')
  expect(s).toMatch(/^\d{1,2}:\d{2} (AM|PM)$/)
})

test('lines age reads in minutes, hours or days', () => {
  expect(fmtAge(19)).toBe('19 min old')
  expect(fmtAge(150)).toBe('2 h old')
  expect(fmtAge(4281)).toBe('2 d old')
  expect(fmtAge(null)).toBe('')
})
