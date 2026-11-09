import { Button } from '@/components/ui/button'
import { copy } from '@/copy'
import { cn } from '@/lib/utils'

type Kind = 'engineDown' | 'noGames' | 'noLines' | 'loading' | 'boardFailed'

const WORDS: Record<Kind, { line: string; hint?: string }> = {
  engineDown: { line: copy.engineDown, hint: copy.engineHint },
  noGames: { line: copy.noGames, hint: copy.noGamesHint },
  noLines: { line: copy.noLinesYet, hint: copy.noLinesHint },
  loading: { line: copy.loading },
  boardFailed: { line: copy.boardFailed },
}

// One quiet block for every state with nothing to show: the line, a hint or the error's own words,
// and a retry when there is something to retry.
export function Empty({ kind, hint, onRetry, className }: { kind: Kind; hint?: string; onRetry?: () => void; className?: string }) {
  const w = WORDS[kind]
  const sub = hint ?? w.hint
  return (
    <div role="status" className={cn('flex flex-col items-start gap-2 px-6 py-10', className)}>
      <p className="text-base font-medium">{w.line}</p>
      {sub && <p className="max-w-[48ch] text-sm text-muted">{sub}</p>}
      {onRetry && <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>{copy.retry}</Button>}
    </div>
  )
}
