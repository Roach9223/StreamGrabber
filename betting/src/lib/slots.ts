import type { Line, Position, Stat } from '@/api/types'

export interface Slot {
  slot: string
  player: string
  playerId: string
  team: string
  position: Position
  share: number | null
  lines: Line[]
}
export interface Slots { starters: Slot[]; alsoPriced: Slot[] }

const ORDER: Position[] = ['QB', 'RB', 'WR', 'TE']
const STARTERS: Record<Position, number> = { QB: 1, RB: 2, WR: 3, TE: 1 }
// Ranks a position until the snap share is known.
const BIG_LINE: Record<Position, Stat> = { QB: 'pass_yds', RB: 'rush_yds', WR: 'rec_yds', TE: 'rec_yds' }

const bigLine = (p: { position: Position; lines: Line[] }) => {
  const l = p.lines.find((x) => x.stat === BIG_LINE[p.position])
  if (l) return 1000 + l.line
  // Only an anytime TD priced: the likelier the score, the bigger the role.
  const td = p.lines.find((x) => x.stat === 'anytime_td')
  if (td) return td.side === 'over' ? td.market : 1 - td.market
  return 0
}

export function orderSlots(lines: Line[], position?: Position): Slots {
  const byPlayer = new Map<string, Omit<Slot, 'slot'>>()
  for (const l of lines) {
    if (position && l.position !== position) continue
    const cur = byPlayer.get(l.player_id)
    if (cur) {
      cur.lines.push(l)
      if (cur.share == null && l.share != null) cur.share = l.share
    } else {
      byPlayer.set(l.player_id, { player: l.player, playerId: l.player_id, team: l.team, position: l.position, share: l.share, lines: [l] })
    }
  }
  const starters: Slot[] = []
  const alsoPriced: Slot[] = []
  for (const pos of ORDER) {
    const group = [...byPlayer.values()].filter((p) => p.position === pos)
    group.sort((a, b) => {
      if (a.share != null || b.share != null) return (b.share ?? -1) - (a.share ?? -1)
      return bigLine(b) - bigLine(a)
    })
    group.forEach((p, i) => {
      const slot = { ...p, slot: `${pos}${i + 1}` }
      if (i < STARTERS[pos]) starters.push(slot)
      else alsoPriced.push(slot)
    })
  }
  return { starters, alsoPriced }
}

export const roleOf = (slots: Slots, player: string) =>
  [...slots.starters, ...slots.alsoPriced].find((s) => s.player === player)?.slot ?? ''

// A player's slot on his own offense: QB1, RB2, WR3 and so on.
export const roleFor = (lines: Line[], leg: { team: string; player: string }) =>
  roleOf(orderSlots(lines.filter((l) => l.team === leg.team)), leg.player)
