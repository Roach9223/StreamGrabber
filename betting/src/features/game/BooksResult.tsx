import type { BookKey, Game } from '@/api/types'
import { copy } from '@/copy'
import { fmtLine } from '@/lib/format'
import { stateTone } from '@/features/left/PickLines'
import { picks } from '@/lib/games'
import { stateWord } from '@/lib/words'

const BOOKS: BookKey[] = ['underdog', 'draftkings', 'fanduel']

// A finished game: what each book's picks did, side by side, each with its final number.
export function BooksResult({ game }: { game: Game }) {
  return (
    <section aria-label={copy.booksFinished} className="flex flex-col gap-2">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{copy.booksFinished}</h3>
      <div className="grid grid-cols-1 gap-6 @min-[900px]:grid-cols-3">
        {BOOKS.map((k) => {
          const gb = game.books[k]
          const legs = picks(gb?.legs ?? [])
          const r = gb?.record
          return (
            <div key={k} role="group" aria-label={copy.books[k]} className="flex min-w-0 flex-col">
              <div className="flex items-baseline justify-between pb-1">
                <span className="font-semibold">{copy.books[k]}</span>
                {r && <span className="num"><span className="text-green">{r.won}</span> - <span className={r.lost ? 'text-red' : 'text-muted'}>{r.lost}</span></span>}
              </div>
              {legs.length === 0 ? (
                <p className="border-t border-line py-2 text-sm text-muted">{copy.noPicks}</p>
              ) : (
                <ul className="flex flex-col">
                  {legs.map((l) => (
                    <li key={`${l.player_id}-${l.stat}-${l.line}`} className="flex items-center gap-3 border-t border-line py-1.5 text-sm">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-semibold">{l.player}</span>
                        <span className="text-xs text-muted">{l.label}</span>
                      </span>
                      <span className="num ml-auto flex shrink-0 items-baseline gap-2">{l.pred != null && <span className="text-xs text-muted">{copy.proj} {fmtLine(l.pred, 1)}</span>}<span className="w-7 text-right font-semibold">{l.live?.have ?? ''}</span></span>
                      <span className={`w-20 shrink-0 text-right ${stateTone(l.live?.state)}`}>{l.live ? stateWord(l.live.state) : copy.didNotPlay}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
