# Future additions

Things agreed on and parked. Each one says what it is, why it waits, and what has to exist first.

## Grade the week-long parlays

**What.** The Week view shows parlays built across the whole week ("Parlays for the week"). Today
they are shown ungraded, with the line "Week parlays are not graded yet." The addition is the same
treatment the same-game parlays got on Nov 9, 2026: Won or Lost on the card, units, a dot per leg,
"2 of 3 legs hit, one leg away", each leg's final number and how far a missed leg finished from its
line, and a season record per tier.

**Why it waits.** The engine rebuilds the week parlays every time the lines refresh and never saves
the ones that were on the board at kickoff. With nothing saved there is nothing to grade: by Monday
the parlay on screen is not the one that was offered on Sunday morning.

**What has to exist first (engine side).**
- Save the week parlays for each book at the first kickoff of the week, the way a game's picks and
  same-game parlays are saved when that game kicks off. A week parlay spans games, so decide once
  whether a parlay is saved at the week's first kickoff or at the kickoff of its own first leg.
- Carry each saved leg's live count and state through the week, as game legs already do.
- Write a record row per saved week parlay (kind, book, tier, units, each leg's state) and a season
  summary per tier, matching the same-game rows the page already reads.

**What the app needs after that.** Small. `TierCards` already draws Won, Lost, Alive and Dead from
the legs' states, and the units and tier record come from the record payload. The Week view passes
the saved parlays instead of the rebuilt ones once the week has started, drops the "not graded yet"
line, and adds a season tile row like the one on a game's Parlays tab.

**Left out on purpose.** A closest-calls list and dollar amounts. Units stay the only money number.
