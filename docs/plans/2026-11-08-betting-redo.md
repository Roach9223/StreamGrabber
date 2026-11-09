# Betting page redo: Broadcast Scorebug

Spec, Nov 8, 2026. Josh's ask: scrap the Betting page and the per-game Bet window, redo them on
a modern stack, keep every feature, reorganise. Direction picked on the decision page: Broadcast
Scorebug (surface brief `.impeccable/surfaces/betting.md` holds the direction contract).

## What it is

A React app at `betting/`, built by Vite into `public/betting/`, shown inside the existing
StreamGrabber window in place of the current Betting view. Streams, boards, History and Settings
are untouched. The shell keeps the rail, the Betting nav item and the health poll that shows it.

Josh uses it in three moments: before kickoff to decide what to bet, during a game to watch his
legs beside the stream, afterwards to read how the week and the season went.

## Architecture

- **Mount.** `#view-betting` in `public/index.html` becomes one full-height iframe pointing at
  `/betting/index.html`. The existing static server already serves anything under `public/`, and
  pkg already bundles `public/**`. The iframe has its own document, so Tailwind's reset and the
  app's fonts never touch the vanilla shell. Same origin, so it calls `/api/bets/*` directly.
- **Shell bridge.** One `postMessage` from the iframe to the shell, `{type: 'open', hash}` for any
  link out to a stream. The shell's book choice (`localStorage.book`) is read by both sides.
- **Build.** `cd betting && bun run build` writes `public/betting/` (hashed assets, base
  `/betting/`). `tools/build.js` runs it before pkg. `public/betting/` is committed so the exe
  builds without bun. `bun run dev` proxies `/api` to 127.0.0.1:47811 for development.
- **Data.** TanStack Query over the four endpoints. Board every 60 s, live every 2 s while a
  game is in play and the tab is visible, record on the Record view and after a refresh, health
  every 2 s until the engine answers then every 30 s. Refresh is a mutation that invalidates
  board and record. Types in `betting/src/api/types.ts`, written from real payloads saved in
  `tools/fixtures/bets/*.json` (board, live, record; they carry no secrets).
- **State.** A small zustand store: selected game, book, tab, props position, game market,
  record filters. Selected game and tab persist to localStorage. The 20 s companion hold (a ring
  of live snapshots stamped with arrival time, the one 20 s old is shown) lives in a hook.
- **Removal.** When the new app is in the exe and checked, the betting code in `public/app.js`
  (about lines 1100 to 1850: renderBets, renderBet, the bet dialog, the pollers) and its CSS in
  `public/styles.css` are deleted. Only the health poll and the nav toggle stay.

## Fit check

Profile: a desktop Operate surface inside an existing Edge app window, lived in for hours on a
game day by one person, one page with four tabs and a record view, no settings of its own; Josh
knows TV scorebugs and sportsbook boards.

| Item | Call | Note |
|:-|:-|:-|
| React 19, TypeScript, Vite, bun | include | |
| TanStack Router | skip | one page; tab and selection are store state, not routes |
| TanStack Query | include | all server state, polling, invalidation after refresh |
| zustand, localStorage conveniences | include | selection, tab, book |
| TanStack Table | adapt | Record and Lines tables only |
| TanStack Virtual, Form, Pacer | skip | lists under 100 rows, no forms |
| shadcn/ui, Tailwind v4, lucide, cn(), CVA | include | Tabs, ToggleGroup, Tooltip, Dialog, ScrollArea, Button, Badge |
| sonner | include | refresh outcome, poll failures |
| i18next | skip | one user, one language; all copy in `copy.ts` so it stays in one place |
| @fontsource | include | Archivo and Archivo Narrow, bundled |
| Vitest, Testing Library | include | grading words, ordering, the 20 s hold, each view with fixtures |
| Playwright smoke | adapt | the repo's visual-check flow against the exe, widths 900 to 3240 |
| Electron | skip | the Edge app window exists |
| App shell, sidebar, command palette | adapt | the shell's rail is the shell; no palette, no settings page |
| Container queries | include | the work area and the props board size from their own width |
| Resizable panes remembered | skip | fixed 520 px left column; it stacks under 1100 px of page width |
| First run | adapt | three empty states: engine not answering (with the start hint), no lines yet, no games |
| Feedback and state | include | refresh progress on the button, lines age, last live update stamp, skeletons |
| Errors and recovery | include | error boundary per pane with Retry, stale badge when a poll fails and old data shows |
| Privacy | include | no telemetry, no remote fonts, no new network |
| Accessibility | include | aria-labels, focus-visible, keyboard tabs, reduced motion, AA contrast |
| Dark and light theme | skip | the shell is dark only; the app matches it |
| Type scale, radius, surfaces | adapt | the direction contract's tokens: radius 4 and 6, one text face and one numeral face |

## Screens

**Header (60 px).** Title, week and lines age, book segment (Underdog, DraftKings, FanDuel),
Refresh lines with progress on the button and a toast on done or fail.

**Bug row (92 px).** One bug per game in kickoff order, horizontally scrolling, keyboard
arrow-navigable. A bug: two team blocks in team color, scores or kickoff time, state line (Final,
4th 4:12 with a pulsing dot, 5:20 PM, Mon 5:15) and the count: "5 of 5 won", "2 of 3 on pace",
"7 picks, final call 4:50". The selected bug is outlined. The first in-play game is selected at
load, else the next kickoff. A Week bug at the left end opens the week view.

**Left column (520 px).**
- Pre-game: the selected game's picks ranked by edge as lower-third lines (name and role, line
  and price, "we say", our chance and the edge right-aligned), each opening the pick's brief
  (why, why not, trust words, line movement, what would change it).
- In play: the same legs with count, state word and pace, the situation box (possession, down and
  distance, last play, "shown 20 s behind the stream"), the last three drives, "This drive
  touches", "The next score decides".
- Always: the record strip, five numbers for the current book (graded, won-lost, win rate against
  board said, units, at the close); clicking it opens the Record view.

**Right pane: the game page** with tabs and counts.
- Picks: the engine's picks in full, the game's tier cards (Safe, Value, Aggressive with legs,
  chance, payout, stake and to win), the pregame brief.
- Props: two offenses side by side, away left, home right, team name bar, quarterback, home or
  away, out load. Position sub-tabs All, QB, RB, WR, TE. Slots QB1 to TE1 ordered by snap share,
  then "Also priced". A slot is a row of line cells: stat, line, Over and Under with chance and
  price, the engine's side lit, green when it carries an edge, count and meter in play. Under each
  column, the defense they face and who is out.
- Game: a card per market (fair and book price per side, pick lit, live words in play), the
  simulation (score, win share, five likely finals as bars), Who is out.
- Parlays: the game's and the week's slips (2 to 3, 3 to 4, 5 to 6 legs), trust words, why and
  why not, stakes.

**Week view** (Week bug): best picks this week ranked, the week card, by-game list, the track
record block (lower picks won at the close, picks rated above 60 percent, sportsbooks no profit).

**Record view** (from the strip or the week view): the ledger table by book and kind, closing
line value, beat-the-close share, the Dec 1 stop check in words.

## Motion

Selecting a bug slides the right pane's content in from the bug's direction (120 ms ease-out) and
the bug's team blocks stretch into the game page's team bars (a scale-and-fade, not a real view
transition). Live counts roll over 200 ms. A state change flashes the cell's border once in the
state color. Only the live dot loops. Reduced motion: cross-fade, static dot.

## Verification

Vitest with the fixtures for every view and the hold. `npm test` still green. `bun run build`,
exe rebuilt to a scratch folder, launched, the Betting nav opens the new page; checked in the exe
on a pre-game game, an in-play game and a final (inject live fixtures if none is in play), every
tab and sub-tab, the hold, a refresh, the engine-down state; page widths 3240, 1720, 1240, 900.
`impeccable detect --json` on the changed targets, the finish reviewer, then DESIGN.md. Local
commits on feat/betting only.

## Out of scope

The game script page, alternates, quarters, team totals, player search, game logs, any engine
change, the rest of the app.
