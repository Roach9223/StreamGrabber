import type { BookKey, Game, Sim } from '@/api/types'
import { copy } from '@/copy'
import { fmtChance, fmtEdge, fmtLine, fmtPrice } from '@/lib/format'
import { stateTone } from '@/features/left/PickLines'
import { teamCode, teamColor } from '@/lib/teams'
import { cn } from '@/lib/utils'
import { stateWord } from '@/lib/words'

// What the simulation expects: the score and how often each side won.
export function SimBox({ sim, game }: { sim: Sim; game: Game }) {
  const home = teamCode(game.home), away = teamCode(game.away)
  return (
    <section aria-label={copy.simTitle} className="flex flex-col gap-2 rounded-md bg-panel p-4">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.simTitle} · <span className="num normal-case tracking-normal">{copy.simGames(sim.games)}</span></h3>
      <div className="num flex items-baseline justify-between">
        <span><span className="text-2xl font-semibold">{fmtLine(sim.away_points, 1)}</span> <span className="text-sm text-muted">{away}</span></span>
        <span><span className="text-sm text-muted">{home}</span> <span className="text-2xl font-semibold">{fmtLine(sim.home_points, 1)}</span></span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-sm" aria-hidden>
        <span style={{ width: `${(1 - sim.home_win) * 100}%`, background: teamColor(away).bg }} />
        <span className="flex-1" style={{ background: teamColor(home).bg }} />
      </div>
      <div className="num flex justify-between text-sm text-muted">
        <span>{copy.winWord(away, fmtChance(1 - sim.home_win))}</span>
        <span>{copy.winWord(home, fmtChance(sim.home_win))}</span>
      </div>
    </section>
  )
}

// Every game market in one table: what a fair price would be, what this book offers, and how it ended.
export function GameTab({ game, book }: { game: Game; book: BookKey }) {
  const markets = game.lines?.markets ?? []
  const graded = markets.some((m) => m.sides.some((s) => s.live))
  // A book with no price on any of these gets one line saying so, not a column of "not offered".
  const offered = markets.some((m) => m.sides.some((s) => s.offers.some((o) => o.book === book)))
  return (
    <div className="grid grid-cols-1 items-start gap-4 @min-[1700px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {game.lines?.sim && <SimBox sim={game.lines.sim} game={game} />}
      {markets.length > 0 && (
        <div className="flex flex-col gap-2">
        {!offered && <p className="px-2 text-sm text-muted">{copy.noMarketsAt(copy.books[book])}</p>}
        <table aria-label={copy.markets} className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-2 py-1.5 font-normal">{copy.market}</th>
              <th className="px-2 py-1.5 font-normal">{copy.side}</th>
              <th className="px-2 py-1.5 text-right font-normal">{copy.fairChance}</th>
              <th className="px-2 py-1.5 text-right font-normal">{copy.fairPrice}</th>
              {offered && <th className="px-2 py-1.5 text-right font-normal">{copy.books[book]}</th>}
              {offered && <th className="px-2 py-1.5 text-right font-normal">{copy.edgeHead}</th>}
              {graded && <th className="px-2 py-1.5 text-right font-normal">{copy.result}</th>}
            </tr>
          </thead>
          <tbody>
            {markets.flatMap((m) =>
              m.sides.map((s, i) => {
                const offer = s.offers.find((o) => o.book === book)
                return (
                  <tr key={`${m.market}-${s.side}`} className="border-t border-line">
                    {i === 0 && (
                      <td rowSpan={m.sides.length} className="px-2 py-1.5 align-top">
                        <span className="font-semibold">{m.name}</span>
                        <span className="num block text-xs text-dim">{copy.booksN(m.books)}</span>
                      </td>
                    )}
                    <td className={cn('px-2 py-1.5', offer?.pick && 'font-semibold text-teal')}>{s.label}</td>
                    <td className="num px-2 py-1.5 text-right">{fmtChance(s.fair_p)}</td>
                    <td className="num px-2 py-1.5 text-right">{fmtPrice(s.fair)}</td>
                    {offered && <td className="num px-2 py-1.5 text-right">{offer ? fmtPrice(offer.price) : <span className="text-dim">{copy.notOffered}</span>}</td>}
                    {offered && <td className={cn('num px-2 py-1.5 text-right', offer && offer.edge > 0 ? 'text-teal' : 'text-dim')}>{offer ? fmtEdge(offer.edge) : ''}</td>}
                    {graded && <td className={cn('px-2 py-1.5 text-right', stateTone(s.live?.state))}>{s.live ? stateWord(s.live.state) : ''}</td>}
                  </tr>
                )
              }),
            )}
          </tbody>
        </table>
        </div>
      )}
    </div>
  )
}
