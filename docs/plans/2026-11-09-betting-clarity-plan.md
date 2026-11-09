# Betting page: one job per region (Nov 9, 2026)

Goal: every number on the Betting page is right and appears once, in the place you would look for it.
Scope: the React app in `betting/` only. No engine change. The look stays the Broadcast Scorebug.
Approved mockup: session scratchpad `mock/mock.html` (real week 9 data). Josh: "the mockup look amazing".

## What changes

1. **Game strip** (`BugRow`, `Bug`, new `FinalChip`). Groups in order: Week, In play, Up next, Finished.
   Live and upcoming games keep the 196 by 72 bug. Finished games are chips in two rows: score with the
   winner bold, the book's won-lost for that game. Chips size to the row so 14 fit at a 1450 px page.
2. **Left column** (`LeftColumn`, `PickLines`, `LiveLegs`, new `Scoreboard`). A scoreboard box, then the
   picks, once. Pre-game: chance and edge. In play: count, "now", state, meter with the line marked.
   Final: final stat, "final", Won or Lost badge, same meter. "so far" never shows on a final.
   On the Week and Record views the column shows the week's record and game-by-game results.
3. **Right pane, pre-game** (`GamePage`, new `Matchup`). One matchup box: quarterbacks, line, who is
   missing in starters (`load_off.toFixed(1)` starters, never a percent), mismatches as a ranked table
   parsed from `brief.reads`, raw text as the fallback. The Picks tab and the second brief are removed.
4. **Right pane, final** (new `BooksResult`). Each book's picks with final number and result, side by
   side. Then "Every line, graded" where lines were saved; a one-line note where they were not.
5. **Game markets** (`GameTab`). One table: fair chance, fair price, the book's price, edge, result.
   "Nothing priced here" rows go; a missing offer reads "not offered". Simulation is the projected
   score and a win split bar. Who is out moves into the matchup box.
6. **Parlays** (`ParlaysTab`, `Slip`, new `ParlayCard`). Season record tiles per tier (won-lost, units,
   hit rate against what we said). Each parlay: tier, legs, pays, chance; graded ones show Won or Lost,
   units, "1 of 2 legs hit, one leg away", and per leg the final number and "Missed, over by 1.5".
7. **Tabs**. Props board, Game markets, Parlays. A tab with nothing in it is hidden.
8. **Week view** (`WeekView`). Best picks still to play, week parlays when there are any, test tiles.
   The By game list moves to the left column.
9. **Record strip** (`RecordStrip`). "35 won, 14 lost, 71% hit, Full record". Detail stays in Record.
10. **Color**. New token `--color-teal: #22c7d6` for an edge; green means Won or Ahead only.
    DESIGN.md updated: tokens, the One Meaning Rule, components above.

## Added before the build (Josh, Nov 9)
1. Projection against result on every graded pick: "we projected 18.5" beside the final number.
   Only games saved after the lines feature carry the projection; older finals leave it off.
2. Parlays in play: Alive with "N of M legs still needed", Dead with the leg that missed.
3. The tier's season record on every parlay card before it is settled ("this tier this season: 0-11").
4. An "Edges only" switch on the Props board. A man keeps his role when the board is cut down.
5. Graded zeros checked against box scores: 29 zeros in week 9, none contradicted. Done, no change.
6. Grading the week-long parlays is parked in `docs/future-addition.md`; the engine has to save them first.

## Not in this plan
- Week parlays are not graded by the engine yet (they are rebuilt, never frozen). The page will show
  them ungraded. Freezing them is an engine job for the week 9 review.
- Record view table and the pick brief dialog stay as built.

## Order and checks
- TDD per piece with Vitest, existing fixtures in `tools/fixtures/bets`; add a final game with lines
  and graded tiers if the fixtures lack one.
- Order: tokens and copy, strip, left column, matchup, final page, markets, parlays, week, record strip.
- `bunx tsc -b`, the betting tests, then `node tools/build.js --out` to a scratch folder and run that exe.
- Pictures from the exe at page widths 2970, 1450, 1100 and 800 on: BUF at MIN pre-game, TB at CHI final
  on DraftKings (lines and parlays), JAX at BAL final (no lines), Week. In play is checked tonight
  on Bills at Vikings if the session is still open; otherwise from the live fixture.
- Commit per piece on `feat/betting`. No push.
