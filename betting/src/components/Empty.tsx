import { copy } from '@/copy'
import { cn } from '@/lib/utils'

type Kind = 'engineDown' | 'noGames' | 'noLines'

const WORDS: Record<Kind, { line: string; hint: string }> = {
  engineDown: { line: copy.engineDown, hint: copy.engineHint },
  noGames: { line: copy.noGames, hint: copy.noGamesHint },
  noLines: { line: copy.noLinesYet, hint: copy.noLinesHint },
}

export function Empty({ kind, className }: { kind: Kind; className?: string }) {
  const w = WORDS[kind]
  return (
    <div role="status" className={cn('flex flex-col gap-2 px-6 py-10', className)}>
      <p className="text-base font-medium">{w.line}</p>
      <p className="max-w-[48ch] text-sm text-muted">{w.hint}</p>
    </div>
  )
}
