---
name: StreamGrabber Betting
description: A broadcast scorebug for your own bets, on a charcoal ground, with one text face and one numeral face.
colors:
  ground: "#141618"
  panel: "#1b1f23"
  raised: "#22272c"
  line: "#24282c"
  line-strong: "#343a40"
  ink: "#ffffff"
  muted: "#9aa3ad"
  dim: "#868e97"
  amber: "#f5b400"
  green: "#3ddc84"
  teal: "#22c7d6"
  red: "#ff6b6b"
typography:
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.4
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    letterSpacing: "0.025em"
    textTransform: uppercase
  num:
    fontFamily: "Archivo Narrow, Arial Narrow, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    fontFeature: "tabular-nums"
  num-display:
    fontFamily: "Archivo Narrow, Arial Narrow, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tabular-nums"
rounded:
  sm: "4px"
  md: "6px"
spacing:
  "2xs": "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  "2xl": "24px"
components:
  bug:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "72px"
    width: "196px"
  bug-hover:
    backgroundColor: "{colors.raised}"
  pick-line:
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  pick-line-hover:
    backgroundColor: "{colors.raised}"
  line-cell:
    backgroundColor: "{colors.raised}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
    width: "148px"
  book-toggle:
    textColor: "{colors.muted}"
    rounded: "3px"
    height: "28px"
    padding: "0 12px"
  book-toggle-on:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
  tab:
    textColor: "{colors.muted}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 12px"
  tab-active:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
---

# Design System: StreamGrabber Betting

## Overview

**Creative North Star: "The Broadcast Scorebug"**

The Betting page is a scorebug for one person's own bets. The week sits in one scrolling strip across the top, grouped and labeled: the Week, games in play, games up next as 196 by 72 px bugs with the two team blocks down the left edge, and finished games as small chips in two rows. Everything under that row is the game you clicked. It is dark, dense and flat: charcoal ground, panels one step lighter, hairline dividers, white type, and numerals in a condensed face so a column of counts reads at a glance from across a desk. The page refuses the sportsbook arrangement of odds pills, a bet slip rail and a tab per market. It also refuses decorative color: team color appears only where it names a team, amber only where something is live, teal only where there is an edge, green only on a win or a count that is ahead, red only on a loss.

The Betting app owns its tokens: they are declared once in `betting/src/index.css`, the app runs in an iframe inside the desktop exe, and the older shell stylesheet (`public/styles.css`) neither reaches it nor inherits from it. Fonts ship with the bundle.

**Key Characteristics:**
- One row of bugs is the navigation; the selected bug carries a 2 px white ring.
- Two faces: Archivo for words, Archivo Narrow with tabular numerals for every number.
- Flat tonal layering, three surfaces, no decorative shadows, no accent stripes.
- Color is state, never ornament: amber live, teal edge, green win, red loss.
- Motion is four one-shot moves and one loop (the live dot).

## Colors

A three-step charcoal ladder with white type, two greys for secondary and tertiary text, and four signal colors that each mean exactly one thing.

### Primary
- **Live Amber** (`amber`): the live dot on a bug that is on, the clock on a live game in the Week view, the "Not updating" badge, a "new starter" note, and the text selection highlight. Amber means something is happening now or needs a glance.

### Secondary
- **Edge Teal** (`teal`): a positive edge, and nothing else: the edge on a pick line, the lit side of a line cell that carries one, the edge column in the markets table, the expected value on a parlay not yet started, the rank of the side a mismatch favors, and the Edges only switch when it is on. It matches the shell accent.
- **Win Green** (`green`): a leg Ahead or Won, a parlay Won or Alive, a won count, a win rate above what the board said, positive units, positive closing line value, and the fill of a count bar that is ahead.
- **Loss Red** (`red`): a leg Lost, negative units, a bad reading in the Week view's track record tiles, and the fill of a count bar that is lost. Red is never used for emphasis.

### Neutral
- **Ground** (`ground`): the page background.
- **Panel** (`panel`): bugs, Week view tiles, the pregame brief box, the dialog, and the active tab.
- **Raised** (`raised`): line cells, the tab list track, the selected book toggle, and every hover or focus fill on a bug, pick line or record strip.
- **Line** (`line`): every divider: header, bug row, column border, section tops.
- **Line Strong** (`line-strong`): the book toggle's border, the dialog border, and the empty track of count bars.
- **Ink** (`ink`): primary text, the selection ring, a leg that is Behind, and the fill of a count bar that is neither ahead nor lost.
- **Muted** (`muted`): secondary text: section labels, pick labels, prices, the bug's count line, tab counts.
- **Dim** (`dim`): tertiary text: the unlit side of a line cell, snap share, "Shown 20 s behind the stream". It reads 4.5:1 on Raised; the darker grey tried first failed on every surface.

### Named Rules
**The Team Color Rule.** Team color appears only where it names a team: the bug's 44 px team blocks, the 6 px bar over an offense in the Props board, and the 6 by 12 px possession tick in Situation. Text never sits in team color and no box is tinted by it.
**The One Meaning Rule.** Amber is live. Teal is an edge. Green is a win. Red is a loss. Before Nov 9, 2026 green did both jobs and a strong pick read as a pick that had won. A color never carries a second job, and nothing is colored to decorate.
**The No Stripe Rule.** No box has a colored left edge or accent stripe. Boxes are told apart by surface step and hairline, nothing else.

## Typography

**Display Font:** none. There is no display size; the largest type is a 24 px numeral.
**Body Font:** Archivo (with system-ui, sans-serif), weights 400, 500, 600.
**Numeral Font:** Archivo Narrow (with Arial Narrow, sans-serif), weights 500, 600, 700, always with `tabular-nums` through the `.num` class.

**Character:** One plain grotesk for words and its condensed sibling for every number. Numbers pack tight and line up in columns; words stay at a reading weight and never shout.

### Hierarchy
- **Headline** (600, 17px): the game title on the game page, the dialog title.
- **Title** (600, 14px): a player's name on a pick line, an offense name, "X have the ball".
- **Body** (400, 14px, 1.4): the base size; brief text, reasons, drive descriptions.
- **Small** (400, 13px): pick labels, tab labels, book names, header meta, the bug's state line (600 in the numeral face).
- **Label** (500, 12px, 0.025em, uppercase): every section heading ("Picks", "In play", "Situation", "Pregame brief", "Also priced").
- **Micro** (400, 11px, 0.025em, uppercase): record strip captions, the "Not updating" badge, "Likely finals".
- **Numerals**: 12px bold in team blocks, 13px in pick-line prices and chances, 14px semibold for bug scores and live counts, 17px semibold for the line-cell number and record strip, 24px semibold in Week view tiles.

### Named Rules
**The Every Number Rule.** Any digit the reader compares (score, count, line, price, chance, edge, percent, clock) is set in Archivo Narrow with tabular figures. Digits inside running prose stay in Archivo.
**The Label Case Rule.** Uppercase is reserved for 11 and 12 px section labels and captions in Muted. Nothing larger is uppercased.

## Layout

The window is desktop only, from about 1100 px to 3440 px wide; the page column is the window less the shell's rail. The frame is a column: a 60 px header (week, lines age, stale badge, book toggle, Refresh), a 92 px bug row that scrolls horizontally with 8 px between bugs and 24 px gutters, then the main area.

The main area is a container query, not a viewport query. At 1100 px and wider it is two columns: a 440 px left column (the scoreboard, your picks once, and in play the situation, drive touches and next score, then the one-line record strip pinned at the bottom; with the Week or the Record on the right it lists every game instead) and a fluid right pane that scrolls on its own. Under 1100 px it stacks: the left column first, full height, the game page beneath, the whole thing scrolling as one.

The game page is its own container. At 900 px and wider its grids go to two or three columns (pick lists two across, brief and markets three across, the Props board two offenses side by side, away left and home right). Under 900 px everything is one column.

Spacing rhythm: 24 px page gutters and game-page padding; 16 px between game-page sections and inside Week tiles; 12 px around left-column sections and between depth-chart slots; 8 px between bugs, between line cells vertically, and inside pick lines; 6 px between line cells horizontally; 4 px and 2 px inside cells. Every cell truncates with an ellipsis rather than wrapping a number.

## Elevation & Depth

Flat tonal layering. Depth is three surface steps (Ground, Panel, Raised) and hairlines in Line; there are no shadows in the system. Hover and focus raise an element one surface step (Panel to Raised) instead of lifting it. The selected bug is marked with a 2 px inset ring in Ink, not a shadow. The one dimmed layer is the dialog overlay at 50 percent black.

### Named Rules
**The Step Up Rule.** Interaction raises surface, not elevation: a hovered bug, pick line or record strip goes Panel to Raised with a 150 ms box-shadow transition for the ring and no transform.

## Shapes

Two radii. Small (4px) on pick lines, line cells, the stale badge, bars, focus outlines and the possession tick; Medium (6px) on bugs, Week tiles, the pregame brief box, buttons and the tab triggers. Team blocks round only their outer corners (top-left on the away block, bottom-left on the home block) so the two blocks read as one spine. Count bars are 4 px tall (6 px in the simulation), fully rounded ends, Line Strong track. The live dot is a 7 px circle. Borders are 1 px and only in Line or Line Strong.

## Components

### Game Strip
- 116 px tall, four labeled groups in drawn order: Week, In play, Up next, Finished. Keyboard order follows drawn order. A finished game is a 146 by 33 px chip: a 3 px team bar, both codes and scores with the winner in Ink, and that book's picks won-lost in Green and Red. Chips fill two rows and the strip scrolls sideways.

### Bug
- **Character:** a broadcast scorebug for one game; the primary action on the page is choosing one.
- **Shape:** 196 by 72 px, Panel, 6px radius; the Week bug is the same 196 px with "Week" and "Best picks for the week". A mouse wheel over the row scrolls it sideways and its scrollbar always shows.
- **Anatomy:** two 44 px team blocks stacked down the left edge in team color with the code in 12 px bold numerals; the score beside each in 14 px semibold numerals once the game has kicked off; a state line (kickoff clock or day and clock before the game, period and clock or "Half" in play, "Final" after) in 13 px semibold numerals; the count line below in 12 px Muted.
- **States:** a live game shows the pulsing amber dot before its state line. Selected carries a 2 px Ink ring. Hover and focus-visible go Raised. Arrow keys, Home and End move the selection, not just focus.

### Pick Line
- **Character:** a lower third: who and what on the first line, the numbers on the second.
- **Layout:** name in 600 with the role and team (RB2 · TB) in 12 px Muted numerals; below it the label, the price, and "we project N" in Muted. Before a count exists the right side is the chance in 17 px numerals over the edge, Teal when positive.
- **In play and final:** the right side becomes the count rolled in, "now · line N" (or "final · line N" once the game is over), then the pace and the state word as a bordered badge in its tone (Ahead and Won Green, Lost Red, Behind Ink). A 4 px meter runs under the row with a tick at the line. After the game the label reads "we projected N" so the projection sits beside the result. "Final" is only ever said of a finished game.
- **States:** 8 by 12 px padding, 4px radius; clickable lines go Raised on hover and open the pick brief dialog.

### Line Cell
- **Character:** one priced line on the Props board with the engine's side lit.
- **Shape:** min 148 px wide, Raised, 4px radius, 8 by 10 px padding.
- **Anatomy:** stat and "proj N" in 12 px Muted; the line in 17 px semibold numerals; both sides beneath in 12 px numerals, the engine's side in Ink semibold (Teal when it carries an edge), the other side Dim; in play, the count "N now" with the pace, after the game "N final" with Won or Lost, and a 4 px meter whose fill is Green ahead, Red lost, Ink otherwise.

### Record Strip
- Two lines at the bottom of the left column: the book and "this season" with "Full record ›" on the right, then won in Green, lost in Red and the hit rate in 17 px semibold numerals. One button that hovers Raised and opens the Record view, where units and closing line value live.

### Matchup
- One Panel box above the tabs before and during a game: each quarterback (amber "new starter" badge when he is), the line and total, who is missing per team counted in starters ("0.5 starters on offense, 0.8 on defense", never a percent) with the regulars named, and a mismatch table: what, the side it favors with its value and league rank in Teal, the other side with its rank in Red when it is bottom five.

### Books Result
- Replaces Matchup once a game is final: the three books side by side, each with its won-lost and every pick as a row of name, label, "proj N" where the projection was saved, the final number, and Won or Lost.

### Markets Table and Simulation
- Game markets are one table: market with the count of books behind the fair price, side, fair chance, fair price, the chosen book's price or "not offered", edge in Teal when positive, and a Result column once graded. The simulation is a projected score for each team over a two-color split bar in team color with each side's win chance. No histogram.

### Parlay Card
- Four categories in order: Most likely, Risky, Aggressive, Highest payout. Each is a section: the name, its definition in one Muted line, then up to three cards, best first (Highest payout shows one). An empty category is one bordered line that says why. A game saved before Nov 9, 2026 shows its cards without the definitions and with one note saying so.
- The card is a Panel. Head: kind ("2-leg stack"), a game tag on lists that span the week, "pays +219 · 33.5% to hit", and on the right the state: expected value in Teal before kickoff, Alive (Green) or Dead (Red) in play, units and a Won or Lost badge after. Under it one sentence: the price to take it at before kickoff, then a dot per leg with "1 of 2 legs hit · one leg away", "2 of 3 legs still needed", or the leg that killed it and whether he went over or fell short. Each leg is a row: tick or cross, player and label, chance, the count, and "Hit" or "Missed, over by 1.5". In a card under 520 px a graded leg takes two lines, the pick then its numbers. No reasons paragraph on the card.
- A row of four season tiles sits above the sections on a game's Parlays tab: won-lost, units, and "hit 33%, we said 36%" per category. A category with nothing graded reads 0 - 0.
- The Week view opens with "Best parlays this week", the same four sections across every game. Under it "Started this week": one line per parlay saved at its first kickoff (category, kind, game tag, price, leg dots, state on the right) that opens to its legs.
- Cards sit two across at 900 px of container and three at 1700.
- Columns: the cards, the markets and the matchup box go side by side at 1700 px of container and wider so no row is read across an ultrawide.

### Book Toggle and Tabs
- The book toggle is three 28 px items inside a 1 px Line Strong border with 2 px padding; the chosen book sits on Raised in Ink, the others in Muted. The game-page tabs sit on a Raised track; the active tab is Panel in Ink and every tab carries its count in 12 px Muted numerals.

### Buttons
- **Outline** (Refresh, Try again): 32 px, 6px radius, 13 px 500 text, 1 px border in the current text color, no fill. Shows "Pulling lines" with a spinner while busy and is disabled when the engine is down.
- **Ghost** (Football board): 28 px, Muted text that goes Ink on hover, no border.

### Dialog (Pick Brief)
- Panel surface, Line Strong border, 24 px padding, max 448 px, over a 50 percent black overlay. Title in Headline, meta line in Muted numerals, then Label-headed blocks: Why, Why not, Market and model, The other side.

### Empty and Error States
- **Engine down:** "The engine is not answering." with a hint, in place of the bug row. **No games:** "No games on the board yet." **No lines:** "No lines yet for this game." Each is a 14 px 500 line with a 13 px Muted hint capped at 48ch, 24 by 40 px padding, no icon, no illustration.
- **Stale:** the header shows an amber-outlined "Not updating" badge while the last good payload stays on screen. **Pane failed:** "This part did not draw." with the message and a Try again button; one pane failing never takes the page down.

### Motion
- **Slide** (120 ms, ease-out, 16 px travel): the right pane's content enters from the side the selection moved.
- **Roll** (200 ms, ease-out, 0.35em rise): a count or score that changed.
- **Bar draw** (240 ms, ease-out, from 20 percent width): the 6 px team bar over an offense.
- **Flash** (700 ms, ease-out, once): a 1 px inset border in the new state color on a pick line or line cell when its state changes (Green for ahead or won, Red for lost, Ink for the rest).
- **Live dot** (1.6 s, ease-in-out, infinite): opacity 1 to 0.35. The only thing that loops.
- **Reduced motion:** slide and roll become a plain fade, the bar draw is dropped, the dot holds still.

## Do's and Don'ts

### Do:
- **Do** set every compared number in Archivo Narrow with tabular figures via `.num`.
- **Do** mark the selected bug with the 2 px Ink ring and raise hovers one surface step.
- **Do** keep layout to the two container queries, 900 px inside the game page and 1100 px for the two-column split.
- **Do** write copy in `copy.ts` in plain short sentences: "The engine is not answering.", "Nothing here carried an edge at the price.", "Paper bet, not yet proven."
- **Do** call the prediction engine "the engine" in every visible string.
- **Do** ship the `prefers-reduced-motion` fallback with any new animation.

### Don't:
- **Don't** put a colored accent stripe or tinted left edge on any box.
- **Don't** use team color on text or as a box fill; it belongs to the team blocks, the 6 px name bar and the possession tick only.
- **Don't** use amber for anything that is not live or stale, teal for anything that is not an edge, green for anything that is not a win, red for anything that is not a loss.
- **Don't** add a third typeface, an icon set, or a display size; the largest type is the 24 px numeral.
- **Don't** add a looping animation; the live dot is the one loop.
- **Don't** arrange the page as odds pills, a bet slip rail or a tab per market.
- **Don't** use exclamation points or hype in copy, or promise profit anywhere.
