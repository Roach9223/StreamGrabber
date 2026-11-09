import type { Game } from '@/api/types'
import { copy } from '@/copy'
import { parseRead } from '@/lib/reads'
import { teamCode } from '@/lib/teams'

const pct = (v: number) => `${Math.round(v * 100)}%`

// Everything about the matchup in one box, once: who is under center, the line, who is missing
// counted in starters, and where one side sits far from the other in league rank.
export function Matchup({ game }: { game: Game }) {
  const b = game.brief
  if (!b) return null
  const teams = [teamCode(game.away), teamCode(game.home)].filter((t) => game.out?.[t])
  return (
    <section aria-label={copy.matchup} className="grid grid-cols-1 items-start gap-x-8 gap-y-3 rounded-md bg-panel p-4 @min-[1700px]:grid-cols-2">
      <dl className="grid grid-cols-1 gap-3 @min-[700px]:grid-cols-3">
        {b.quarterbacks.map((q) => (
          <div key={q.team}>
            <dt className="text-xs text-muted">{copy.qbOf(q.team)}</dt>
            <dd className="font-semibold">
              {q.name}
              {q.new && <span className="ml-2 rounded-sm border border-current px-1.5 text-2xs uppercase tracking-wide text-amber">{copy.newStarter}</span>}
            </dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted">{copy.lineWord}</dt>
          <dd className="num font-semibold">{b.line} · {copy.total(b.total)}</dd>
        </div>
        {teams.map((t) => {
          const o = game.out[t]
          return (
            <div key={t}>
              <dt className="text-xs text-muted">{copy.missing(t)}</dt>
              <dd className="num font-semibold">{copy.startersOut(o.load_off.toFixed(1), o.load_def.toFixed(1))}</dd>
              <dd className="text-sm text-muted">
                {o.regulars.length
                  ? o.regulars.map((r) => `${r.name} (${r.position}${r.share != null ? `, ${copy.ofSnaps(pct(r.share))}` : ''})`).join(', ')
                  : copy.noRegularOut}
              </dd>
            </div>
          )
        })}
      </dl>
      {b.reads.length > 0 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1.5 font-normal">{copy.mismatches}</th>
              <th className="py-1.5 text-right font-normal">{copy.edgeTo}</th>
              <th className="py-1.5 text-right font-normal">{copy.againstTeam}</th>
            </tr>
          </thead>
          <tbody>
            {b.reads.map((r) => {
              const m = parseRead(r.text)
              return m ? (
                <tr key={r.text} className="border-t border-line">
                  <td className="py-1.5 pr-3">{m.what}</td>
                  <td className="num whitespace-nowrap py-1.5 text-right"><span className="font-semibold">{m.team}</span> {m.value} <span className="text-teal">#{m.rank}</span></td>
                  <td className="num whitespace-nowrap py-1.5 pl-4 text-right"><span className="font-semibold">{m.vsTeam}</span> {m.vsValue} <span className="text-red">#{m.vsRank}</span></td>
                </tr>
              ) : (
                <tr key={r.text} className="border-t border-line"><td colSpan={3} className="py-1.5 text-muted">{r.text}</td></tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
