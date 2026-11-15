// Team codes as the engine sends them, with a block color and the text color that reads on it.
export interface TeamInfo { code: string; bg: string; fg: string }

export const TEAMS: Record<string, TeamInfo> = {
  'Arizona Cardinals': { code: 'ARI', bg: '#97233f', fg: '#ffffff' },
  'Atlanta Falcons': { code: 'ATL', bg: '#a71930', fg: '#ffffff' },
  'Baltimore Ravens': { code: 'BAL', bg: '#241773', fg: '#ffffff' },
  'Buffalo Bills': { code: 'BUF', bg: '#00338d', fg: '#ffffff' },
  'Carolina Panthers': { code: 'CAR', bg: '#0085ca', fg: '#111111' },
  'Chicago Bears': { code: 'CHI', bg: '#0b162a', fg: '#ffffff' },
  'Cincinnati Bengals': { code: 'CIN', bg: '#fb4f14', fg: '#111111' },
  'Cleveland Browns': { code: 'CLE', bg: '#311d00', fg: '#ffffff' },
  'Dallas Cowboys': { code: 'DAL', bg: '#003594', fg: '#ffffff' },
  'Denver Broncos': { code: 'DEN', bg: '#fb4f14', fg: '#111111' },
  'Detroit Lions': { code: 'DET', bg: '#0076b6', fg: '#ffffff' },
  'Green Bay Packers': { code: 'GB', bg: '#203731', fg: '#ffffff' },
  'Houston Texans': { code: 'HOU', bg: '#03202f', fg: '#ffffff' },
  'Indianapolis Colts': { code: 'IND', bg: '#002c5f', fg: '#ffffff' },
  'Jacksonville Jaguars': { code: 'JAX', bg: '#006778', fg: '#ffffff' },
  'Kansas City Chiefs': { code: 'KC', bg: '#e31837', fg: '#ffffff' },
  'Las Vegas Raiders': { code: 'LV', bg: '#000000', fg: '#ffffff' },
  'Los Angeles Chargers': { code: 'LAC', bg: '#0077b8', fg: '#ffffff' },
  'Los Angeles Rams': { code: 'LA', bg: '#003594', fg: '#ffffff' },
  'Miami Dolphins': { code: 'MIA', bg: '#008e97', fg: '#111111' },
  'Minnesota Vikings': { code: 'MIN', bg: '#4f2683', fg: '#ffffff' },
  'New England Patriots': { code: 'NE', bg: '#002244', fg: '#ffffff' },
  'New Orleans Saints': { code: 'NO', bg: '#d3bc8d', fg: '#111111' },
  'New York Giants': { code: 'NYG', bg: '#0b2265', fg: '#ffffff' },
  'New York Jets': { code: 'NYJ', bg: '#125740', fg: '#ffffff' },
  'Philadelphia Eagles': { code: 'PHI', bg: '#004c54', fg: '#ffffff' },
  'Pittsburgh Steelers': { code: 'PIT', bg: '#ffb612', fg: '#111111' },
  'San Francisco 49ers': { code: 'SF', bg: '#aa0000', fg: '#ffffff' },
  'Seattle Seahawks': { code: 'SEA', bg: '#002244', fg: '#ffffff' },
  'Tampa Bay Buccaneers': { code: 'TB', bg: '#d50a0a', fg: '#ffffff' },
  'Tennessee Titans': { code: 'TEN', bg: '#0c2340', fg: '#ffffff' },
  'Washington Commanders': { code: 'WAS', bg: '#5a1414', fg: '#ffffff' },
}

const BY_CODE: Record<string, { name: string } & TeamInfo> = {}
for (const [name, t] of Object.entries(TEAMS)) BY_CODE[t.code] = { name, ...t }
// ESPN spells a few codes its own way.
const ALIAS: Record<string, string> = { ARZ: 'ARI', LAR: 'LA', WSH: 'WAS', JAC: 'JAX' }

export const teamCode = (fullName: string) =>
  TEAMS[fullName]?.code ?? fullName.split(/\s+/).map((w) => w[0]).join('').toUpperCase()

// The page is near black, and so are a few clubs' colors. A color darker than the floor is mixed
// toward white, hue kept, until a bar or a block of it shows against the panels.
const FLOOR = 0.06
const lift = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  const rgb = [n >> 16, (n >> 8) & 255, n & 255]
  for (let t = 0; t <= 1; t += 0.02) {
    const out = '#' + rgb.map((v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, '0')).join('')
    if (luminance(out) >= FLOOR) return out
  }
  return hex
}

export const teamColor = (code: string) => {
  const t = BY_CODE[ALIAS[code] ?? code]
  return t ? { bg: lift(t.bg), fg: t.fg } : { bg: '#343a40', fg: '#ffffff' }
}

export const nick = (code: string) => {
  const t = BY_CODE[ALIAS[code] ?? code]
  return t ? t.name.split(' ').pop()! : code
}

export const fullName = (code: string) => BY_CODE[ALIAS[code] ?? code]?.name ?? code

// WCAG relative luminance contrast, for the test that keeps every team block readable.
export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

export function contrast(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}
