// Shapes of the four payloads, field names exactly as the local engine sends them.
// Checked against tools/fixtures/bets/*.json (Nov 8, 2026).

export type BookKey = 'underdog' | 'draftkings' | 'fanduel'
export type Position = 'QB' | 'RB' | 'WR' | 'TE'
export type Stat = 'pass_yds' | 'pass_tds' | 'rush_yds' | 'rush_attempts' | 'receptions' | 'rec_yds' | 'anytime_td'
export type Side = 'over' | 'under'
export type LegState = 'ahead' | 'behind' | 'won' | 'lost' | 'push' | 'wait' | 'open'

export interface LegLive { have: number | null; state: LegState; pace: number | null }

export interface Line {
  book: BookKey
  game_id: string
  player_id: string
  player: string
  position: Position
  team: string
  opponent: string
  status: string | null
  stat: Stat
  line: number
  side: Side
  label: string
  price: number | null
  market: number
  model: number | null
  win: number
  edge: number
  books: number
  flags: string[]
  reasons: string[]
  other: { side: Side; win: number; price: number | null; edge: number } | null // null on a one-way line
  pred: number | null
  stake: number | null
  ok: boolean
  share: number | null
  trust: string
  live?: LegLive
}
export type Leg = Line

export interface Tier {
  kind: string
  legs: Leg[]
  chance: number
  cash: number
  apart: number
  top: number
  pays: string
  terms: string
  ev: number
  need: string
  stake: number
  because?: string
  against?: string
  games?: string[] // the games its legs are in
  mults?: number[] // a flex entry: what it pays by number of misses
}
export type TierKey = 'safe' | 'value' | 'aggressive' | 'payout'
// Since Nov 9, 2026 a category is a list, best first. A game saved before that holds one entry or null.
export type TierSlot = Tier[] | Tier | null
export interface Tiers {
  safe: TierSlot
  value: TierSlot
  aggressive: TierSlot
  payout?: TierSlot
  why: string | null
  empty?: Partial<Record<TierKey, string>> // why a category has nothing
}
// A week parlay as it stood before its first leg kicked off, with every leg marked.
export interface WeekParlay { week: string; book: BookKey; key: TierKey; first: string; kickoffs: Record<string, string>; entry: Tier }

export interface BookRecord { won: number; lost: number; push: number; none: number; open: number }
export interface GameBook { legs: Leg[]; lines: Line[]; tiers: Tiers; record?: BookRecord }

export interface Offer {
  book: string
  name: string
  line: number | null
  price: number
  win: number
  edge: number
  pick: boolean
  stake: number | null
  price_edge: number | null
}
export interface MarketSide {
  side: string
  label: string
  fair_p: number
  fair: number
  offers: Offer[]
  best: string | null
  live?: LegLive
}
export interface Market {
  market: 'moneyline' | 'spread' | 'total' | string
  name: string
  line: number | null
  books: number
  anchor: string
  sides: MarketSide[]
}
export interface Sim {
  home_win: number
  home_points: number
  away_points: number
  scores: [number, number, number][]
  games: number
  cover_over: number
  win_over: number
}
export interface TeamOut {
  load: number
  load_off: number
  load_def: number
  groups: Record<string, number>
  regulars: { player_id?: string; name: string; position: string; group?: string; share?: number; why?: string }[]
}
export interface Read { text: string; team: string; slot: string }
export interface Brief {
  away: string
  home: string
  line: string
  total: number
  favorite: string
  by: number
  quarterbacks: { team: string; name: string; new: boolean }[]
  reads: Read[]
}

export interface Game {
  game_id: string
  home: string
  away: string
  kickoff: string
  lines_pulled: string | null
  lines_age_min: number | null
  final_call: boolean
  final_call_at: string | null
  books: Record<BookKey, GameBook>
  lines: { pulled: string | null; markets: Market[]; sim: Sim | null } | null
  out: Record<string, TeamOut>
  brief: Brief | null
  scratches: { at: string; out: string[] } | null
}

export interface TrackCell { book: string; value: string; label: string; note: string; tone: 'ok' | 'warn' | 'bad' }
export interface BookInfo {
  name: string
  proven: boolean
  legs: number
  week: Tiers
  window: Tiers
}
export interface Board {
  made: string
  season: number
  week: number
  projected: string
  injuries: Record<string, number>
  credits_left: number
  notes: string[]
  books: Record<BookKey, BookInfo>
  games: Game[]
  trust: Record<string, string[]>
  track: TrackCell[]
  window: { kickoff: string; games: number; lines_pulled: string | null }
}

export interface LiveScore { abbr: string; score: number }
export interface LiveState {
  state: 'pre' | 'in' | 'post'
  halftime: boolean
  period: number
  clock: string
  detail: string
  home: LiveScore
  away: LiveScore
}
export interface Situation {
  team: string
  down: string
  last: string
  clock: string
  period: number
  drive: string
  result: string | null
}
export interface Drive { team: string; result: string; description: string; score: boolean }
export interface LiveGame extends Game {
  made: string
  espn_id: string
  live: LiveState
  situation: Situation | null
  drives: Drive[]
}
export interface LivePayload { at: string; games: LiveGame[]; week?: WeekParlay[]; halftime: { on: boolean; games: number; legs: number } }

export interface Summary {
  kind: 'prop' | 'stack' | 'week'
  by: 'book' | 'stat' | 'side' | 'by' | 'tier'
  book: BookKey
  key: string
  n: number
  won: number
  lost: number
  push: number
  rate: number
  said: number
  units: number | null
  closed: number
  clv: number | null
  close_edge: number | null
  beat: number | null
  price_edge: number | null
}
export interface RecordRow {
  game_id: string
  week: string
  game: string
  kickoff: string
  kind: 'prop' | 'stack' | 'week'
  tier?: string
  picks?: { player: string | null; label: string; state: string }[] // a parlay's legs
  book: BookKey
  player: string
  label: string
  stat: Stat
  side: Side
  line: number
  price: number | null
  win: number
  edge: number
  market: number
  by: 'market' | 'model'
  have: number | null
  state: LegState
  units: number | null
  close: number | null
  close_books: number
  clv: number | null
  close_edge: number | null
}
export interface RecordPayload { at: string; games: Record<string, unknown>; waiting: unknown; errors: unknown; rows: RecordRow[]; summary: Summary[] }

// The shell answers { up: false } alone while the engine is down.
export type Health = { up: false } | HealthUp
export interface HealthUp {
  up: true
  ok: boolean
  busy: string | null
  week: number
  made: string
  lines_pulled: string | null
  credits_left: number
  halftime: boolean
  final_call: boolean
  closing: boolean
}
