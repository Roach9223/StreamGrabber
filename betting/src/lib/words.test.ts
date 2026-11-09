import { statWord, statShort, stateWord, driveWord, marketWord, sideWord } from './words'

test('stats read as words', () => {
  expect(statWord('rec_yds')).toBe('Receiving yards')
  expect(statShort('rush_attempts')).toBe('carries')
  expect(statWord('anytime_td')).toBe('Anytime TD')
})

test('leg states read as words', () => {
  expect(stateWord('ahead')).toBe('Ahead')
  expect(stateWord('wait')).toBe('Waiting')
  expect(stateWord('open')).toBe('Open')
})

test('drive results read in plain words', () => {
  expect(driveWord('Downs')).toBe('turnover on downs')
  expect(driveWord('Punt')).toBe('punt')
  expect(driveWord('TD')).toBe('touchdown')
})

test('markets and sides read as words', () => {
  expect(marketWord('moneyline')).toBe('Moneyline')
  expect(sideWord('under', 'underdog')).toBe('Lower')
  expect(sideWord('over', 'draftkings')).toBe('Over')
})
