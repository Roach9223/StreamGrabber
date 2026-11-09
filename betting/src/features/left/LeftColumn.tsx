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
    <div className="flex flex-col @min-[1100px]:h-full">
      <div className="@min-[1100px]:min-h-0 @min-[1100px]:flex-1 @min-[1100px]:overflow-y-auto">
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
