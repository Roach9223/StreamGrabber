import { TEAMS, teamCode, teamColor, nick, contrast } from './teams'

test('all 32 teams are known by full name', () => {
  expect(Object.keys(TEAMS).length).toBe(32)
  expect(teamCode('Chicago Bears')).toBe('CHI')
  expect(teamCode('Tampa Bay Buccaneers')).toBe('TB')
  expect(teamCode('Los Angeles Rams')).toBe('LA')
  expect(teamCode('Washington Commanders')).toBe('WAS')
})

test('an unknown name falls back to its initials', () => {
  expect(teamCode('Nowhere Nobodies')).toBe('NN')
})

test('nick is the last word of the team name', () => {
  expect(nick('CHI')).toBe('Bears')
  expect(nick('TB')).toBe('Buccaneers')
  expect(nick('XYZ')).toBe('XYZ')
})

test('every team color carries a text color that reads at 3:1 or better', () => {
  for (const code of Object.keys(TEAMS).map((n) => TEAMS[n].code)) {
    const { bg, fg } = teamColor(code)
    expect(contrast(bg, fg)).toBeGreaterThanOrEqual(3)
  }
})
