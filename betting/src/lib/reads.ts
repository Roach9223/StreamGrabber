export interface Mismatch { what: string; team: string; value: string; rank: number; vsTeam: string; vsValue: string; vsRank: number }

// The engine writes a read as one sentence: "Opposite ends: <what>. BUF +0.23 (rank 1), against MIN -0.24 (rank 32)."
// Split so the page can show it as a row; anything written another way comes back null and is shown as written.
const SHAPE = /^[^:]*:\s*(.+?)\.\s+(\w+)\s+(\S+)\s+\(rank (\d+)\),\s+against\s+(\w+)\s+(\S+)\s+\(rank (\d+)\)\.?$/

export function parseRead(text: string): Mismatch | null {
  const m = SHAPE.exec(text)
  if (!m) return null
  const what = m[1][0].toUpperCase() + m[1].slice(1)
  return { what, team: m[2], value: m[3], rank: Number(m[4]), vsTeam: m[5], vsValue: m[6], vsRank: Number(m[7]) }
}
