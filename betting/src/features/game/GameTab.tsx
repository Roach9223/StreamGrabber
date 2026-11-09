import type { BookKey, Game, Market, Sim, TeamOut } from '@/api/types'
import { copy } from '@/copy'
import { fmtChance, fmtEdge, fmtLine, fmtPrice } from '@/lib/format'
import { nick, teamCode, teamColor } from '@/lib/teams'
import { cn } from '@/lib/utils'
import { stateWord } from '@/lib/words'
import { stateTone } from '@/features/left/LiveLegs'

const pct = (v: number) => `${Math.round(v * 100)}%`

export function MarketCard({ market, book }: { market: Market; book: BookKey }) {
  return (
    <section aria-label={market.name} className="flex flex-col gap-2 rounded-md bg-panel p-4">
      <header className="flex items-baseline gap-2">
        <h3 className="font-semibold">{market.name}</h3>
        <span className="num text-xs text-muted">{market.books} books</span>
      </header>
      <ul className="flex flex-col gap-1.5">
        {market.sides.map((s) => {
          const offer = s.offers.find((o) => o.book === book)
          const lit = !!offer?.pick
          return (
            <li key={s.side} className={cn('num flex items-baseline gap-3 rounded-sm px-2 py-1', lit && 'bg-raised')}>
              <span className={cn('font-medium', lit && 'text-green')}>{s.label}</span>
              <span className="text-xs text-muted">{copy.fair} {fmtPrice(s.fair)} · {fmtChance(s.fair_p)}</span>
              <span className="ml-auto flex items-baseline gap-2">
                {offer ? (
                  <>
                    <span className={cn('text-xs', offer.edge > 0 ? 'text-green' : 'text-dim')}>{fmtEdge(offer.edge)}</span>
                    <span className="font-semibold">{fmtPrice(offer.price)}</span>
                  </>
                ) : <span className="text-xs text-dim">{copy.noLinesHere}</span>}
                {s.live && <span className={cn('text-xs font-semibold', stateTone(s.live.state))}>{stateWord(s.live.state)}</span>}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function SimBox({ sim, game }: { sim: Sim; game: Game }) {
  const home = teamCode(game.home), away = teamCode(game.away)
  const max = Math.max(...sim.scores.map((s) => s[2]))
  return (
    <section aria-label={copy.sim} className="flex flex-col gap-3 rounded-md bg-panel p-4">
      <header className="flex items-baseline gap-2">
        <h3 className="font-semibold">{copy.sim}</h3>
        <span className="num text-xs text-muted">{copy.simGames(sim.games)}</span>
      </header>
      <div className="num flex items-baseline gap-4">
        <span className="text-2xl font-semibold">{fmtLine(sim.away_points, 1)}<span className="ml-1 text-sm text-muted">{away}</span></span>
        <span className="text-2xl font-semibold">{fmtLine(sim.home_points, 1)}<span className="ml-1 text-sm text-muted">{home}</span></span>
        <span className="ml-auto text-sm">{copy.homeWin(nick(home))} <span className="font-semibold">{fmtChance(sim.home_win)}</span></span>
      </div>
      <div className="flex flex-col gap-1">
        <h4 className="text-2xs uppercase tracking-wide text-muted">{copy.likelyFinals}</h4>
        <ul className="num flex flex-col gap-1 text-xs">
          {sim.scores.map(([h, a, p]) => (
            <li key={`${h}-${a}`} className="flex items-center gap-2">
              <span className="w-16">{home} {h}, {away} {a}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-sm bg-line-strong"><span className="block h-full bg-ink" style={{ width: `${(p / max) * 100}%` }} /></span>
              <span className="w-10 text-right text-muted">{(p * 100).toFixed(1)}%</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function OutBlock({ out, game }: { out: Record<string, TeamOut>; game: Game }) {
  const teams = [teamCode(game.away), teamCode(game.home)].filter((t) => out[t])
  if (teams.length === 0) return null
  return (
    <section aria-label={copy.whoIsOut} className="flex flex-col gap-3 rounded-md bg-panel p-4">
      <h3 className="font-semibold">{copy.whoIsOut}</h3>
      <div className="grid grid-cols-1 gap-4 @min-[700px]:grid-cols-2">
        {teams.map((t) => {
          const o = out[t]
          const groups = Object.entries(o.groups).sort((a, b) => b[1] - a[1])
          return (
            <div key={t} className="flex flex-col gap-1.5 text-sm">
              <div className="flex items-center gap-2">
                <span className="inline-block h-3 w-1.5 rounded-sm" style={{ background: teamColor(t).bg }} aria-hidden />
                <span className="font-medium">{nick(t)}</span>
                <span className="num ml-auto text-xs text-muted">{copy.outLoad(pct(o.load_off))}, {copy.defOut(pct(o.load_def))}</span>
              </div>
              {groups.length > 0 && (
                <p className="num text-xs text-muted">{groups.map(([g, v]) => `${g} ${pct(v)}`).join(' · ')}</p>
              )}
              {o.regulars.length > 0 ? (
                <ul className="flex flex-col gap-0.5 text-xs">
                  {o.regulars.map((r) => <li key={r.name}>{r.name} <span className="text-muted">{r.position}{r.share != null ? `, ${pct(r.share)} of snaps` : ''}</span></li>)}
                </ul>
              ) : <p className="text-xs text-dim">{copy.nobodyOut}</p>}
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function GameTab({ game, book }: { game: Game; book: BookKey }) {
  const markets = game.lines?.markets ?? []
  return (
    <div className="flex flex-col gap-4">
      {markets.length > 0 && (
        <div className="grid grid-cols-1 gap-3 @min-[900px]:grid-cols-3">
          {markets.map((m) => <MarketCard key={m.market} market={m} book={book} />)}
        </div>
      )}
      {game.lines?.sim && <SimBox sim={game.lines.sim} game={game} />}
      {game.out && <OutBlock out={game.out} game={game} />}
    </div>
  )
}
