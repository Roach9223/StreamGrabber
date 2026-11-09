# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Existing app: Node HTTP server, vanilla JS UI, packaged to one Windows exe with pkg, shown in an Edge or Chrome app window (1180 by 820 by default). Decided Nov 8, 2026 for the Betting redo: React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, TanStack Query, bun; built to static files the Node server serves, inside the same window. No Electron.

## Users

One person: the owner, on a Windows PC with an ultrawide monitor, during NFL season. Three situations, confirmed Nov 8, 2026:

- Before kickoff, deciding what to bet: reads the picks and every priced line, then places bets on Underdog or a sportsbook from what the page shows.
- During the game, the stream (mpv, about 20 s behind live) on one side and this window beside it, watching how the bets stand and what the next score decides.
- After the games, seeing how the week went: what won and lost, the record, closing line value.

Nobody else reads it.

## Product Purpose

StreamGrabber plays live sport streams without ads. Its Betting section turns a separate local prediction engine's output into something a person can act on: which lines carry an edge, why, how a bet stands while the game is on, and whether the method is working over the season. Success is a bet placed with understanding before kickoff and a glance during the game that answers "how am I doing" without reading.

## Positioning

The engine runs on this PC with the owner's own data and prices every player line and game market at three books, graded live from the box score. No sportsbook or picks app shows the model's side of every line, the snap share behind each role, who is out, and a live grade of the bets in one place next to the stream.

## Operating Context

- The engine is a separate process the app starts at launch and talks to on localhost. The app reads: health, the board (games, per-book legs, lines, tiers, out block, brief, simulation), the live payload (frozen picks graded against ESPN's box score, situation and drives), the record (graded picks, closing line value), and can ask for a free refresh.
- Three books: Underdog (pick'em, no prices), DraftKings and FanDuel (priced). Picks are frozen at the final call about 30 minutes before kickoff.
- Weekly rhythm: lines pulled during the week, the card read on Sunday morning, games through Sunday night and Monday, the week graded Tuesday.
- Window sizes: from 1180 wide up to the full ultrawide (3440), often beside mpv.

## Capabilities and Constraints

Keep every feature (confirmed): per-book boards, picks with edge and reasons, every priced line per player, game markets with fair prices, the simulation, week parlays sized to a bankroll with stakes, who is out by snap share, the pregame brief and reads, live grading with counts and pace, the stream companion in play, the record and closing line value, the Dec 1, 2026 keep-or-stop check.

Constraints:
- The repo is public (MIT). Nothing in it names the engine's project or its paid data sources. The engine is "the engine" or "a separate local engine".
- No telemetry, update pings, remote fonts or third-party scripts at runtime. Network only to localhost and the user's own choices.
- Pick'em books have no prices; wording must not promise profit anywhere. DraftKings picks are paper only until proven.
- The engine's API is the data contract; the UI does no betting math of its own.
- Desktop only. No phone layout. Window widths from about 1100 to 3440 px.

## Brand Commitments

Name: StreamGrabber. Voice: plain, short, no hype, no exclamation marks, no em dashes. Honest about uncertainty ("not proven", "paper only"). No visual constraint has been pinned for the Betting redo; the old look is evidence, not authority.

## Evidence on Hand

- Real data every week from the engine (saved payload samples in the session scratchpad: board, live, record).
- The existing UI in `public/app.js` and `public/styles.css` as the record of what the features are.
- No testimonials, no benchmarks, no customers. Never invent any.

## Product Principles

- Show the model's side of every line, not only the picks; the reader decides.
- A glance during the game answers "how am I doing"; reading is for before kickoff.
- Say what is not proven as plainly as what is.
- One person's tool: density and speed over onboarding.
- Nothing leaves the PC.
