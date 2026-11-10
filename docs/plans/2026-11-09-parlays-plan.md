# Parlays: four categories, best first (Nov 9, 2026)

Goal: a game's Parlays tab lists the best parlays for that game, and the Week view lists the best
parlays overall. One to three per category. Each category has a definition printed on the page.
Scope: the React app in `betting/` and the engine's parlay payload. Built and in `dist`.

## The categories

| Category | Legs | Chance every leg hits | Ranked by | Shown |
|---|---|---|---|---|
| Most likely | 2 | 1 in 3 or better | chance to hit | up to 3 |
| Risky | 2 to 3 | between 1 in 6 and 1 in 3 | expected return | up to 3 |
| Aggressive | 3 to 4 | between 1 in 15 and 1 in 6 | expected return | up to 3 |
| Highest payout | 4 to 6 | 1 in 40 or better | payout | 1 |

Rules that hold for all four:
- Every leg is a pick the engine would bet on its own.
- A parlay is listed only when its expected return is above zero.
- Risky and Highest payout take no leg that wins under 40% of the time.
- Two parlays in one category never share more than half their legs.
- A parlay listed under Highest payout is not repeated under Aggressive.
- An empty category says why in one line. Nothing is padded to fill a slot.

## Payload

`tiers` and `week` hold a list per category key (`safe`, `value`, `aggressive`, `payout`), an `empty`
map of key to reason, and `why` when the whole set is empty. Each parlay names its `games`.
A game saved before Nov 9, 2026 holds one parlay or null per key. `tierList()` reads both shapes.
The live payload adds `week`: every week parlay saved at its first leg's kickoff, with each leg's
live count and state. Record rows add `kind: "week"` and summaries group by book and by category.

## The page

1. **Game, Parlays tab** (`ParlaysTab.tsx`). Four season tiles, the rule in one line, then a section
   per category: name, definition, up to three cards, best first. Cards keep Won, Lost, Alive, Dead,
   units, a dot per leg and how far a missed leg finished from its line. A graded leg takes two
   lines in a narrow card. Cards go two across at 900 px of container and three at 1700.
2. **Week view** (`WeekView.tsx`). "Best parlays this week" first, same four sections from one
   ranking of every game's same-game parlays and the parlays across games. Each card is tagged with
   its game or games. Under it "Started this week": one line per saved parlay with its state, opening
   to the legs. Best picks and the test tiles follow.
3. **Old games.** A game saved under the earlier rules shows its parlays without today's definitions
   and with one note saying so. Empty categories are left out there.
4. **Record view.** A "Week parlays" section beside props and same-game parlays.
5. The right pane returns to its top when the game or view changes.

## Grading

Same-game parlays grade with their game, up to three per category from here on. Week parlays are
saved when their first leg kicks off and graded when their last leg settles. Week rows carry units
and each leg's state, no closing price. Highest payout starts at 0 - 0. The other three keep their
record.

## Checked

Vitest 122, `tsc -b` clean, `npm test`. Pictures through the exe at 2970, 1450, 1100 and 800 px on the
Parlays tab and the Week view, all three books, no console errors and no sideways scroll.
