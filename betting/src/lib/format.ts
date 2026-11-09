export const fmtPrice = (p: number | null | undefined) => (p == null ? '' : p > 0 ? `+${p}` : `${p}`)

export const fmtChance = (p: number) => `${(p * 100).toFixed(1)}%`

export const fmtEdge = (e: number) => {
  const v = (e * 100).toFixed(1)
  return e >= 0 ? `+${v}` : v
}

export const fmtLine = (n: number, decimals?: number) => (decimals == null ? `${n}` : n.toFixed(decimals))

export const fmtUnits = (u: number | null | undefined) => (u == null ? '' : `${u >= 0 ? '+' : ''}${u.toFixed(2)}`)

export const fmtClock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString([], { weekday: 'short' })

export const fmtAge = (min: number | null | undefined) => {
  if (min == null) return ''
  if (min < 90) return `${Math.round(min)} min old`
  if (min < 36 * 60) return `${Math.floor(min / 60)} h old`
  return `${Math.floor(min / 1440)} d old`
}
