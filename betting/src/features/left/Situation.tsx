import type { LiveGame } from '@/api/types'
import { Button } from '@/components/ui/button'
import { copy } from '@/copy'
import { openShell } from '@/lib/shell'
import { nick, teamColor } from '@/lib/teams'
import { driveWord } from '@/lib/words'

// Possession, down and the last play, plus the last three drives in words. Held 20 s so it matches the picture.
export function Situation({ live }: { live: LiveGame }) {
  const s = live.situation
  const drives = live.drives.slice(0, 3)
  return (
    <section aria-label={copy.situation} className="flex flex-col gap-3 border-t border-line p-3">
      <h2 className="px-3 pt-1 text-xs font-medium uppercase tracking-wide text-muted">{copy.situation}</h2>
      {s && (
        <div className="flex flex-col gap-1 px-3">
          <p className="flex items-center gap-2 font-semibold">
            <span className="inline-block h-3 w-1.5 rounded-sm" style={{ background: teamColor(s.team).bg }} aria-hidden />
            {copy.hasBall(nick(s.team))}
            <span className="num ml-auto text-sm text-muted">{s.period}Q {s.clock}</span>
          </p>
          <p className="num text-sm">{s.down}</p>
          <p className="text-sm text-muted">{s.last}</p>
        </div>
      )}
      {drives.length > 0 && (
        <div className="flex flex-col gap-1 px-3">
          <h3 className="text-xs text-muted">{copy.lastDrives}</h3>
          <ul className="flex flex-col gap-0.5 text-sm">
            {drives.map((d, i) => (
              <li key={i} className={d.score ? '' : 'text-muted'}>
                {nick(d.team)} {driveWord(d.result)}, {d.description}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 px-3">
        <p className="text-xs text-dim">{copy.behindStream}</p>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted hover:text-ink" onClick={() => openShell('#/football')}>{copy.footballBoard}</Button>
      </div>
    </section>
  )
}
