import type { BookKey, Game, LiveGame, RecordPayload } from '@/api/types'
import { RecordStrip } from '@/components/RecordStrip'
import { useHeld } from '@/hooks/useHeld'
import { gameState } from '@/lib/games'
import { DriveTouches } from './DriveTouches'
import { LiveLegs } from './LiveLegs'
import { NextScore } from './NextScore'
import { PickLines } from './PickLines'
import { Situation } from './Situation'

interface Props { game: Game; live: LiveGame | undefined; book: BookKey; record: RecordPayload | undefined }

// Before kickoff: the picks. In play: the same legs with their counts, the situation and what the
// next drive can move, all held about 20 s so they line up with the stream. The record is always there.
export function LeftColumn({ game, live, book, record }: Props) {
  const held = useHeld(live)
  const state = gameState(game, live)
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {state === 'pre' || !held ? (
          <PickLines game={game} book={book} />
        ) : (
          <>
            <LiveLegs live={held} book={book} />
            {state === 'live' && (
              <>
                <Situation live={held} />
                <DriveTouches live={held} book={book} />
                <NextScore live={held} book={book} />
              </>
            )}
          </>
        )}
      </div>
      <RecordStrip record={record} book={book} />
    </div>
  )
}
