import type { BookKey, Game, LiveGame, RecordPayload } from '@/api/types'
import { RecordStrip } from '@/components/RecordStrip'
import { gameState } from '@/lib/games'
import { DriveTouches } from './DriveTouches'
import { LiveLegs } from './LiveLegs'
import { NextScore } from './NextScore'
import { PickLines } from './PickLines'
import { Situation } from './Situation'

interface Props { game: Game; live: LiveGame | undefined; book: BookKey; record: RecordPayload | undefined }

// Before kickoff: the picks. In play: the same legs with their counts, the situation and what the
// next drive can move. The live data arrives already held 20 s by the shell. The record is always there.
export function LeftColumn({ game, live, book, record }: Props) {
  const state = gameState(game, live)
  return (
    <div className="flex flex-col @min-[1100px]:h-full">
      <div className="@min-[1100px]:min-h-0 @min-[1100px]:flex-1 @min-[1100px]:overflow-y-auto">
        {state === 'pre' || !live ? (
          <PickLines game={game} book={book} />
        ) : (
          <>
            <LiveLegs live={live} book={book} />
            {state === 'live' && (
              <>
                <Situation live={live} />
                <DriveTouches live={live} book={book} />
                <NextScore live={live} book={book} />
              </>
            )}
          </>
        )}
      </div>
      <RecordStrip record={record} book={book} />
    </div>
  )
}
