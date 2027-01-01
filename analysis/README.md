# Puzzle analysis

These command-line tools use Deno, like the test suite. Run them from any
working directory; no browser or server is required. They load the generator,
scorer, and deduction functions from the game's `logos.js`.

## Move recaps

To opt in, open Options during or after a solo game and click the
current seed's difficulty three times to unlock **Puzzle analysis**.
Enable **Show post-game recaps** there. The browser remembers this
setting. You can also turn it on after finishing a game to see that
game's recap. Once unlocked, click the difficulty in the recap overview
to reopen **Puzzle analysis** directly.

The end panel shows the difficulty and up to three highlights. Select
one to jump to it. The laurels return to the overview. Select them
again to see up to six highlights grouped by category. Categories
appear in the order they first occur, with moves in chronological
order within each group. The footprints open the moves at the last position you viewed, or at the
first move. Select them again to start from move one. The left arrow
from there shows the starting board.

Press the hint button (∵) on a missed finish, a missed opening from two
discards or a shortcut to see why the suggested placements work. For
a two-clue intersection or an odd-even chain, ∵ shows what each clue
rules out, then places the tile. This works both for a missed chance
and for a clever move, where the hint starts from the board before
the move.

For an “either way” move, ∵ shows each possibility in pencil on the
same starting board. The last step clears the pencil marks and shows
what follows in both cases. When an ordering and a neighboring pair
offer an alternative to Suppose, ∵ shows how the clues establish the
order of two tiles in the same row and where that lets you place one.

When the recap says a move was available earlier, ∵ works at either
end of the link and explains the move on the earlier board. Use the
arrows to step through the deductions. Press the footprints or ∵ to return to
where you started, or step back from the first deduction.

If a mistake ended the game, the last step highlights the failed
placement or discard. Use **Explain mistake** to see the proof and
the footprints to resume the recap. With **Continue after loss**
enabled, the recap waits until you finish the puzzle in Zen mode.

### Chronicle recordings

New solo results also save their moves locally, even with post-game
recaps turned off. The Chronicle has no viewer for these recordings yet.
To inspect one in the browser console, use `await loadRunMoves(id)` with
the run's numeric database key. It returns a reconstructed history, or
`null` if no recording exists. To find the keys, use
`(await accessRunHistory(null, true)).runs`.

The `moves` object store in the `logos` IndexedDB database uses the same
keys as `runs`. Each value is gzip-compressed JSON with a format version,
an initial position and a list of actions. The `dt` field counts milliseconds
since the last numeric game clock reading. A null value means Zen mode.
Diagnostic exports also include wall time and every intermediate board.
The archive omits wall time and reconstructs boards on demand.

Saving a recording uses a separate transaction after the score commits.
A loss and a subsequent Zen completion each get their own recording.
Recordings stay out of scoreboard uploads and ordinary Chronicle queries.

### Loading diagnostic exports

In a solo game, **Load move history** in Puzzle analysis opens a completed
JSON export in the current tab. It replaces the current puzzle without
recording a result. With recaps enabled, loading a game opens its
overview. Once analysis is unlocked, you can also open **Puzzle analysis…**
from Options before starting a puzzle. Leave the seed field empty to
see the link.

When opening `index.html` directly from disk, a launcher can pass a
completed history in `#moves=`. Use gzip followed by base64url
so the whole export fits in one shell argument. For example, from the
repository root with GNU coreutils:

```sh
moves=$(gzip -c <analysis/histories/e2c7dbb7-extreme.json | basenc --base64url -w0)
chromium "file://$PWD/index.html#moves=$moves"
```

This opens the same view as **Load move history**. The fragment contains
the entire history, so reloading shows the same game even if the file
changes. Only local file URLs accept this option.

When a discard places a tile automatically, the move description
mentions where the discarded tile went or, failing that, what filled
its slot. Moves with their own explanations leave out this detail.

Clever moves carry their explanations on the moves themselves, including
each discard in a sequence. A move that was available much earlier also
carries its own note. Follow the move number to see the earlier board
with the relevant clue highlighted. The earlier move always includes
a link forward to the eventual move.

Other observations have their own replay steps.
The board and clock stay still while the relevant clues light up. Bottlenecks
appear before the move. A recorded cascade appears just before its
first placement, including when a discard triggers that placement.
Other missed opportunities appear when the alternative is available,
before the next decision.

For a shortcut, the note before the first discard highlights the clues
for up to two placements already available at that point. If one placement
would immediately force the discarded tile into another column, the
replay explains that connection and highlights both clues. The arrows
follow the recorded moves. The detailed command-line report includes the
shorter sequence used to verify the shortcut.

The timer follows the recorded game clock at each step. New exports
include `timerElapsed` in milliseconds on the initial position and each
event, with `null` for the Zen infinity display. Older exports only have
`elapsed`, the time since recording started including pauses. The replay
uses that approximation for those files.

Analysis uses the full history. Replay skips abandoned suppositions and
trims rewound moves unless they contain a selected recap moment. If a
rewind lands partway through an applied sub-lemma, replay shows the
return to that position in the outer supposition.
**Reject assumption** returns to the main board or outer supposition in
one step, highlighting the resulting placement or discard.
**Apply moves** jumps to the resulting board and clock without repeating
the tentative moves. Consecutive applications through nested suppositions
share a single step. If the application stopped at a mistake, the step
marks the failed tile and shows how many moves took effect. The next move
number counts only successful main-board moves.

The replay uses the current game's recorded positions. It skips other
failed clicks and hints. Clue highlights show possible deductions, and dimming
reflects which clues are exhausted because manual dismissals aren't
recorded. Revealing an Extreme clue changes the clue set, so those games
offer replay without captions.

### Command line

The [sample histories](histories/) use the eight-digit hexadecimal seed
from each export. Extreme games add `-extreme` before `.json`.

```sh
./analysis/recap analysis/histories/7a317ee2.json analysis/histories/84f14ffc-extreme.json
./analysis/recap --moments analysis/histories/*.json
deno test --allow-read=logos.js analysis/recap_test.js
```

Pass one or more solo move history exports. The report uses the seed and
mode in each file. It lists all candidate observations in descending order
of experimental interest score (0–100). These scores are for comparing
observations within a game. They aren't player scores or puzzle ratings.
Timing includes regenerating the puzzle and analyzing the history, excluding
startup, reading the JSON and formatting the report.

Use `--moments` for a preview of the player-facing recap. Each game gets
a seed and difficulty heading, followed by up to three short captions in
move order. **Clever move** marks a deduction supported by the play,
including moves inside Suppose. **Missed opportunity**
marks an earlier placement, a shorter route or a contradiction followed
by further exploration. **Alternative approach** shows how combining
clues could have avoided Suppose. **Bottleneck** marks a point where only one
clue offers progress or the first placement. **Cascade** marks a long
run of placements or a finish possible with placements alone.
Multiple moments can share a label. Replay headings show the category even when stepping
through from an earlier move. The default report retains tile
and column details.

Only observations scoring at least 70 qualify. An indirect
sequence shares a caption with its opening. Higher scores take priority
when move ranges overlap, with one exception. A shortcut that would
skip a clever move stays in the detailed report but gets no caption.
A single relationship explaining several consecutive discards earns
more weight than one explaining a single move. Separate deductions of
the same kind can both appear, but a synthesized relationship gets
only one caption, even if it explains moves in different columns.

Each selected missed opportunity reduces the score of further examples
of the same kind by 15 points. For example, missed contradictions score
95, 80, then 65, so the third falls below the cutoff. This does not
reduce the score of a missed placement or a shortcut. If the same clue
became impossible several times, show it only once, preferring the
example followed by the most moves in Suppose. The detailed report
keeps the original scores and all examples.

Observations from abandoned branches or rewound moves fill any remaining
spots after the surviving moves have been considered.

The analysis looks for clever moves within Suppose, including
nested and abandoned branches, using the tentative board at each step.
It skips the assumptions themselves and the automatic move after Reject
when looking for deductions.

Once moves have been successfully applied to the main board, they get
the full analysis, including cascades, bottlenecks and missed chances.
The recap points to the original Suppose steps, even for nested moves.
Applying to an outer supposition alone doesn't confirm a move. If Apply
stops at a mistake, only the moves before it get the full analysis.

Move numbers count real board moves from 1. Position #0 is the starting
board. `F@4` places F in column 4 and `F!4` rules it out there. Suppose
steps use the upcoming move number. For example, a supposition before
move 1 starts at 1.1, and a branch from that step starts at 1.1.1.
The tool ignores elapsed time, hints and failed board moves. It requires
a fixed clue set throughout the run. Revealing an Extreme clue during
play isn't supported yet.

* A direct move follows from one clue targeting one tile, including automatic
  row consequences. An indirect move may have a chain of such deductions.
  The listed clues give one possible explanation, which can be longer than
  the player's reasoning. Ordinary moves leave the clues unhighlighted
  when the proof uses more than three clues.
* For placements, check whether both candidates in a slot imply the
  move using the same clue. For discards, look for a slot one or two
  columns away with just two candidates, including the discarded tile.
  If placing the other candidate forces a third tile into the disputed
  slot, the discard follows either way. Check pairs and triples in both
  directions, optionally followed by a same-column clue.
* Two clues can narrow the same tile to different sets of columns. When
  the player places it in the only column common to both sets, highlight
  both clues. Describe the choice spatially when possible. For a triple,
  check that the distance from one tile explains the full restriction.
  Only list column numbers when there are two alternatives. A discard
  can make the same placement by leaving one tile in a slot or one
  column for a tile.
* If no pair suffices, check whether three clues together leave only
  the position the player chose. This can earn a Clever move, but
  overlooking a three-clue intersection never counts as a Missed chance.
* Look for the first time two clues together would place a tile on the
  main board. If it stays unresolved for eight more moves, check how far
  placements alone would go with that tile in place. Report a missed
  opportunity if this adds at least two placements to the original reach.
* A missed opening starts with a discard that enables a second clue to
  rule out one of the last two candidates in a slot. The remaining tile
  must unlock another immediate placement. Show the opening if the slot
  stays unresolved for eight more moves and the player eventually fills
  it without making either suggested discard. This can reveal another
  way into a row even when a different route already solves the puzzle.
* Three consecutive neighbor relationships from different clues alternate
  odd and even columns, even if the direction changes. Start with a fixed
  tile and look for a unique position for the last tile while both
  intermediate tiles still have both parities available. Credit a placement
  within eight moves or flag the missed opportunity if it remains open.
* Two or three tiles in a row may have only that many columns between
  them. Look for at least two consecutive discards of other tiles from
  those columns. Keep ordinary pairs in the detailed report. Only show
  a triple in the recap when the other side of the row is also a triple.
* A newly placed tile can open three clues at once. Each clue must
  independently place a different tile that could not already be placed
  directly. Ignore stacks where all three targets share a column. Keep
  these follow-ups in the detailed report only.
* [Synthesized clues](#synthesized-clues) can explain a move that requires
  at least five parallel rounds of ordinary deductions, or remains out of
  reach when those deductions stop. Each round uses the board at its start
  for all clues and then applies automatic row consequences. The recap favors
  a relationship that explains several consecutive moves on the same tile,
  then fewer source clues and a simpler relationship. The replay highlights
  the original clues and describes the inferred relationship. A direct
  explanation takes precedence over a collision covering the same moves.
* Two triples that share an end must extend in opposite directions if
  their middle tiles are distinct and in the same row, or if their far
  ends are. The shared tile needs two columns on each side. Include
  consecutive edge discards in the explanation even when another clue
  accounts for those on its own. If a synthesized clue explains the
  same run, keep the higher ranking but show the whole five-tile chain.
  If an order clue fixes the direction of the line, group consecutive
  indirect discards of positions that fit only the reverse direction.
  Discards that rule out a position in both directions still belong
  to the deduction about the chain itself.
  Once the shared tile is placed, the same-row pair reserves two
  columns at a known distance from it.
  If the player hasn't used that relationship, look for the move that
  leaves only one possible center for the five tiles. Report a missed
  opportunity if the center stays unresolved for eight more moves
  without a single clue settling it. Skip copied Apply moves.
* When an order clue fixes the direction of a triple, the recap can
  explain edge discards by showing the resulting sequence. For example,
  C left of A turns the reversible A–C–F into F–C–A, ruling out F in
  the last two columns.
* Two neighbors in one row can have two possible positions as a pair
  that overlap in one column. Look for consecutive discards of other
  tiles there. The neighbors can come from a pair clue or from a triple
  whose third tile belongs to another row.
* If all three tiles of a triple share a row, check both orientations
  unless an order clue fixes the direction. Every possible span may
  cover a particular column, ruling out other tiles there. Conversely,
  placing the middle tile fixes the span. If that leaves no room for
  another tile in the row, it explains discarding the middle tile.
* A two-clue collision tests a discarded tile in its former slot. One clue
  fixes a second tile and another forces a different tile into the original
  slot. Prefer a direct explanation covering the same moves, even if
  it takes fewer than five rounds. For the ends of a triple, the replay
  states the two-column gap when it explains the discard on that board.
  If no direct explanation covers the run, opening the highlight shows
  the first discard as a three-step **What if?** in pencil, followed by
  the recorded discard. Replay from start skips these hypothetical steps.
* To find a narrow opening, apply all available single-clue deductions
  in parallel rounds from the initial board. Look for at least five
  rounds before a single new placement, matching the player's first
  placement. Check that just one clue could produce a placement on the
  board immediately before that move.
* For a mid-game bottleneck, look for three positions with no available
  placements and at most three productive clues each. Highlight the last
  position if just one clue offers a move and the next one or two moves
  unlock at least ten placements. A new supposition or a failed Apply
  breaks the sequence.
* If two or three clues still offer discards, allow up to five productive
  clues in each of the preceding two positions. After three positions
  without a placement available, look for a move that immediately unlocks
  at least three placements. Withhold its clue and follow all remaining
  clues, including further discards. Highlight the clue only if that
  process stalls without placing a single tile.
* An opening increases the number of tiles reachable by following only
  direct placements and automatic consequences, including tiles already
  placed. The report flags gains of at least two, or a newly available
  finish at or before the first placement. An earlier opportunity
  requires the resulting placements to have been directly available for
  at least five intervening moves.
* For an actual cascade, count tiles placed on the main board, including
  automatic placements and those made by discarding. Look for at least
  24 tiles with at most one non-placing discard per eight tiles. Prefer
  the most tiles, then the fewest discards. A run can start inside
  Suppose and continue on the main board after a successful Apply.
  If a placement-only finish opens on the first
  move of the run or the discard immediately before it, link to that
  move and report only the recorded run. Show at most one cascade.
* Once a placement-only finish is available, look for at least five
  consecutive discards without any placements. A shortcut must account
  for every one of those discards in at least two fewer moves. The search
  follows direct placements from the same starting board, expanding at
  most 128 positions per search. It may miss alternatives. If a selected
  shortcut already suggested a placement, omit it from other shortcuts.
  Keep a remaining suggestion only if it can start a route that covers
  the whole run without explicitly making the repeated placement.
  The detailed report keeps both original routes.
* A placement-only finish on its own earns a cascade highlight only when it becomes
  possible at or before the first placement. If no recorded run starts
  there and the player makes at least eight more discards, show a missed
  opportunity instead. Highlight the clue for the first placement on the
  solver’s route and count subsequent discards, including those that
  place a tile.
* Check each uninterrupted stretch of Suppose for the first impossible
  row or clue. Stop looking for clever deductions at that point. If at
  least eight more moves follow in that stretch, link to the contradiction
  and highlight the row or clue. Rewinds and changes of depth break the
  count. The analysis makes no inference about when the player noticed.
* If no placement is available and at least ten tiles remain,
  check both sides of a top-level assumption. Highlight the assumption
  if placements and automatic row deductions alone solve one branch and
  expose a contradiction in the other.
* Otherwise, for a top-level branch of at least five steps at such a
  stall, try placing a tile forced by two or three combined clues. Report
  an alternative at the first assumption if single-clue deductions can
  finish the puzzle after that placement but can't do so beforehand.

## Difficulty

```sh
./analysis/puzzle 3f1ad099
./analysis/puzzle b73aa28a ec29e0c8
./analysis/puzzle 'file:///home/peff/work/logos/index.html#seed=3f1ad099'
```

Multiple seeds or URLs produce separate reports in command-line order;
`--trace` applies to each puzzle. The stdin `--position` mode still accepts
one snapshot and cannot be combined with seed arguments.

Each puzzle gets a stanza headed by its seed, numeric score, and label,
such as `Seed 3f1ad099 — 52.63 (medium)`, followed by ten-route averages of
the placement-first scoring metrics. Blank lines separate puzzles.
The score is excess discards + 5 × scarcity, averaged over ten routes,
with Easy below 47 and Medium below 70. This default output does not reveal
clues or moves.
See [DIFFICULTY.md](DIFFICULTY.md) for the methodology.

For extreme puzzles, use `--extreme` or a URL containing the `extreme` flag:

```sh
./analysis/puzzle 0e2b42be --extreme
./analysis/puzzle 'file:///home/peff/work/logos/index.html#seed=0e2b42be&extreme'
```

These report the original extreme puzzle's effort score and skull count,
such as `Seed ac185eca — 125.99 (3 skulls)`, followed by solving metrics.
Seeds without an extreme variant are reported as such, and processing continues
with the remaining inputs. Reports include scarcity, excess discards, and the
score split between real-board deductions and used suppositions.
`--extreme` applies to every input; URL flags apply only to their own input.
Snapshots automatically select extreme mode and restore any revealed clues;
the difficulty rating still describes the original puzzle without assistance.

The Extreme score uses the ordinary formula, excess discards + 5 × scarcity,
averaged over ten deterministic routes. It includes ordinary real-board work
and the work inside selected suppositions, including nested proofs. Rolled-back
work still counts; discarded search attempts do not. There is no extra penalty
for making a supposition or for its depth. Each skull represents 50 effort
points, rounded up, with no cap. These ratings use Extreme difficulty version 6;
older cached ratings are lazily recomputed, including formerly unavailable and
zero-skull ratings. Extreme mode and puzzle generation are unchanged.

At each real-board stall, the rating first combines pairs of clues, enforcing
both clues and row uniqueness. These deductions are free, but the ordinary work
around them still counts: puzzles needing no assumptions now receive an effort
rating too. Analysis reports useful two-clue deductions and maximum assumption
depth separately. Hypothetical branches still use ordinary propagation. Hint
explanations retain their existing solver, so a puzzle needing no assumptions
in its rating may still receive a chalk contradiction in its hint walkthrough.

Single-level contradictions retain their existing selection rules. When they
cannot advance the board, the solver tries nested contradictions, currently
limited to two assumption levels. It explores distinct outer boards ranked
by determined tiles, then remaining candidates, until it proves a contradiction
or exhausts the shared trial budget. There is no board-count cutoff: the most
productive boards can all come from correct guesses. Inner searches prefer guesses
with fewer symbol positions or slot candidates. Successful guessed solutions
do not count as deductions. Recursive calls share the rating route's 20,000-trial
budget. At the cutoff, the route uses any contradiction already found and
continues deductions that need no trials. If some routes remain unfinished,
the rating averages the completed routes; if none finish, it averages their
partial scores. Analysis marks these ratings as estimates and reports how
many routes completed. They can underestimate difficulty. Exhausting the
bounded search without progress still displays infinite skulls. That denotes a
solver limitation, not a proof that deeper reasoning cannot solve the puzzle.

## A position where you wanted help

In Options, click the difficulty readout three times to unlock Puzzle analysis
(only one click is needed afterward). Choose **Copy position**, then run:

```sh
./analysis/puzzle --position
```

Paste the snapshot, press Enter, then Ctrl-D to finish input. You can also pipe
JSON into the command or redirect a saved snapshot:

```sh
./analysis/puzzle --position < position.json
```

This prints the whole puzzle's difficulty, a board-shaped table of candidates
for each slot, all available clue observations, and the next suggested deduction.
Placed tiles appear in brackets. An observation groups reductions to one
symbol from one clue; multiple clues can offer the same reduction. Automatic row placements are separate from
that count. Printed column and clue numbers start at one.

## Walkthroughs

Add `--trace` to either mode to reveal successive hints through the solution:

```sh
./analysis/puzzle 3f1ad099 --trace
./analysis/puzzle --position --trace < position.json
```

This uses the game's expanded hint walkthrough, including explicit explanations
of placements that normal play makes automatically. It is not a trace of a
randomized difficulty-scoring route, and its step count should not be compared
directly with the difficulty metrics.

When ordinary deductions run out, the walkthrough inserts numbered lemmas
with substeps for the chalk assumption, deductions, contradiction, and proven
discard. If single-level lemmas cannot advance the board, the same bounded
nested search supplies recursive certificates for the walkthrough. Inner steps
use numbers such as `30.46.1`; rejecting the inner guess restores its enclosing
chalk board, and only the outer rejection changes the real board. It then
resumes the main proof. If the bounded search cannot prove a lemma, it prints
the stalled board instead of claiming a complete solution.

The tools reject unsupported generator versions and snapshots inconsistent
with their seed. They do not change the game, run history, or stored settings.

## Experimental extreme costs

For experimental extreme bottleneck costs, run from the repository root:

```sh
deno run --allow-read=logos.js analysis/extreme-cost.js 0 d40791eb ac185eca 59
```

This writes one JSON record per seed, with ten deterministic routes and their
arithmetic means. Routes vary clue order and trial tie-breaking. Each selected
failed assumption records candidate eliminations and propagation passes before
the solver reports a contradiction, plus the progress after rejecting it.
Elimination counts exclude making the assumption itself. They measure solver
work, not narrated proof steps or the shortest possible argument; a propagation
sweep can continue after a clue has already become impossible.

The legacy `score` is the sum of each lemma's eliminations raised to 1.5, averaged
over ten routes. Nested costs appear in `children`; their scores are added
recursively. Parent eliminations exclude hypothetical inner work but include
each proved inner discard once. Progress after rejecting the outer assumption
is excluded as before. This gives longer branches more weight. The output also
keeps recursive unweighted elimination totals and maximum assumption depth for
comparison.
This experimental tool reports null averages if any route is incomplete;
the game instead uses the estimate fallback described above. The former
rating mapped this legacy score to `ceil(score / 1500)` skulls; the current
game uses `ceil(effort / 50)` instead. Reported time covers all ten rating
routes, excluding puzzle generation.

## Experimental two-clue deductions

Compare the existing extreme rating with a pass that combines pairs of clues:

```sh
deno run --allow-read=logos.js analysis/two-clue-cost.js 1000 > /tmp/two-clue.jsonl
deno run analysis/two-clue-summary.js < /tmp/two-clue.jsonl
deno run analysis/two-clue-summary.js --csv < /tmp/two-clue.jsonl > /tmp/two-clue.csv
```

The count selects the first 1,000 seeds with an extreme variant, scanning
upward from hexadecimal seed zero. An optional second argument changes that
starting seed. To analyze one particular puzzle:

```sh
deno run --allow-read=logos.js analysis/two-clue-cost.js --seed a56f91ef
```

The tool compares legacy rating behavior with the integrated two-clue pass.
The current game rating uses the latter, with zero cost for pair deductions.
It tries pairs whenever ordinary propagation stalls on the real board,
before searching for a contradiction.
Each pair enumerates compatible assignments to its symbols, enforcing both
clues, agreement on shared symbols, and distinct columns for different
symbols in the same row. Pairs can interact through row uniqueness even
without a shared symbol. Unsupported positions are removed; the first useful
pair counts as one deduction, and ordinary propagation resumes. Pair order
varies across the same ten deterministic routes used by the baseline.

Hypothetical branches still use ordinary propagation. The experiment therefore
measures the benefit of applying pair deductions before assumptions, rather
than strengthening every part of the search. It retains the existing
contradiction selection policy, work accounting, and trial budget. Stronger
real-board deductions can change the selected route, so the heuristic score
is not guaranteed to decrease for every puzzle.

Raw output records contradiction scores and pair-deduction counts separately.
The summary compares pair costs of 0, 10, 50, and 100 points; these are
sensitivity checks, not calibrated difficulty weights. Score and skull
comparisons use puzzles completed on all routes by both methods. With zero
pair cost, a puzzle solved entirely by pairs has score zero and zero skulls;
that was the game rating behavior before version 6. Timings
cover all ten routes, with pair compilation included in the experimental
summary, but exclude puzzle generation and extreme clue pruning.

Check tuple enumeration, pair support, baseline agreement, and the recorded
puzzle's one-deduction solution with the standard test suite:

```sh
./test deno
```

The initial 1,000-puzzle run examined 1,227
consecutive seeds (`00000000` through `000004ca`); both methods completed
all ten routes for every puzzle. 147 puzzles needed no assumptions with
the pair pass. These results use the original generation version 1 and
extreme rating version 2 as the baseline. Version 3 integrates the zero-cost
pair pass; the other experimental deduction weights are not used in the game.

## Effort replay and legacy comparisons

The `extreme-cost.js` tool also includes each route's `effort` replay, with ten-route means
under `averages.effort`. Its score is the ordinary formula, excess discards +
5 × scarcity, accumulated across the real board and every selected supposition.
`real` and `hypothetical` split the totals; `proofs` records each supposition's
own metrics and nested `children`. A proof's own score excludes its children,
while the hypothetical total includes every level once. Search attempts which
were not selected contribute nothing. The replay preserves the current
rating solver's selection policy, rather than the hint solver's separate
progress-per-explanation-step policy.

Replay uses the normal placement-first observation model, including free row
cascades and three free discards per stretch. Each assumption starts a fresh
stretch; its parent resumes its saved stretch after rollback. The proved
rejection counts as a reduction in the parent, but adds no scarcity charge:
its proof already paid for establishing it. Contradictions end a branch, with
an immediately available empty-domain observation preferred over other moves.
Two-clue deductions remain free and restricted to the real board, matching the
existing rating policy; they reset a discard stretch if they unlock placements.
Ordinary deductions before and after these deductions still accrue effort.

This is the current in-game score, including ordinary solving work for puzzles
that need no suppositions. Incomplete routes retain partial metrics, but this
tool reports null `averages` unless all routes completed. The score measures
following the selected reasoning, not discovering which suppositions to try.

To sample Extreme puzzles and compare the legacy numeric rating with current effort:

```sh
deno run --allow-read=logos.js analysis/extreme-comparison.js 150 > /tmp/extreme-comparison.csv
gnuplot -c analysis/extreme-comparison.gnuplot /tmp/extreme-comparison.csv /tmp/extreme-comparison.png
```

The sampler uses a fixed xorshift32 stream starting at `0x731b9a2d`, retaining
seeds with an extreme variant until the requested sample size is reached. Each
puzzle uses ten routes and the usual 20,000-trial budget. It appends `ac185eca`
and `aac80a9c` as separately labeled references, excluded from the random sample.
CSV rows retain incomplete/stalled statuses with no effort value. `old_score`
and `skulls` retain the legacy version-5 values for these comparisons;
`effort` is the current score. The exporters request `compareLegacy` to obtain
both formulas from the same selected routes. The plot
shows a sample close-up and a full-scale view including both references; its
axes are sized for the default 150-puzzle sample.

## Extreme ratings versus recorded time

Export the browser history with
`copy(JSON.stringify((await accessRunHistory(null, true)).runs, null, 2))`
and save the JSON as `analysis/scores`. Then run:

```sh
deno run --allow-read=logos.js,analysis/scores analysis/extreme-times.js analysis/scores > /tmp/extreme-times.csv
python3 analysis/extreme-times-summary.py /tmp/extreme-times.csv
gnuplot -c analysis/extreme-times.gnuplot /tmp/extreme-times.csv /tmp/extreme-times.png
```

The CSV preserves every Extreme run with an inclusion flag and exclusion
reason. Analysis uses the earliest recorded timed solo win for each supported
seed, excluding losses, untimed completions, and later wins. It does not impose
a time cutoff or remove puzzles whose ratings disagree with their times.
Both ratings are recomputed with the current ten-route, 20,000-trial settings;
partial ratings are excluded. Times are active play minutes, excluding pauses.
`prior_runs` counts earlier recorded Extreme runs on that seed, including losses
and untimed completions: earliest recorded timed win need not mean first exposure.

The summary reports Pearson linear and Spearman rank correlations, including
sensitivity checks without the 80-minute puzzle, without earlier recorded
attempts, and for wins under 15 minutes. These are descriptive comparisons on
completed games, not validation on an independent test set. The plot includes
full-range panels and explicitly cropped detail panels; its title and axes are
currently sized for the 67 eligible puzzles in the November 16 export.

For effort distributions, compare a larger random sample with the eligible
played runs (the two reference puzzles are excluded from the random sample):

```sh
deno run --allow-read=logos.js analysis/extreme-comparison.js 1000 > /tmp/effort-sample.csv
python3 analysis/effort-distribution.py /tmp/effort-sample.csv /tmp/extreme-times.csv /tmp/effort-distribution
gnuplot -c analysis/effort-distribution.gnuplot /tmp/effort-distribution.dat /tmp/effort-distribution.png 1000 67
```

The summary JSON reports quantiles, score-band counts, and completion status.
The chart compares percentages in categorical score bands of unequal numeric
widths, not histogram density. Pass the actual complete sample sizes as the
last two plotting arguments. Played puzzles are a separate observational set;
do not use their upper-tail frequency to infer random-generation frequency.

## Supposition penalties and skull calibration

Both comparison CSV exporters now append `suppositions`: the mean number of
used assumptions across ten routes, counting every nested assumption once.
This is distinct from the existing outer bottleneck count. The baseline effort
score is unchanged. Regenerate the CSVs before running:

```sh
python3 analysis/supposition-penalties.py /tmp/effort-sample.csv /tmp/extreme-times.csv /tmp/penalties
gnuplot -c analysis/supposition-penalties.gnuplot /tmp/penalties.dat /tmp/penalties.png
```

The experiment evaluates `effort + penalty * suppositions` for penalties 0–40.
The baseline presentation is the live game's `ceil(effort / 50)`. The recalibrated divisor is
`50 * mean(adjusted effort) / mean(original effort)` over the random sample.
This preserves mean continuous skull units, not exactly the rounded mean skull
count. A positive divisor rescaling never changes numeric ordering, but may
lower skull counts for deduction-only puzzles whose scores did not increase.

The JSON reports skull-count changes, the penalty's share of adjusted effort,
and strict ordering reversals among all pairs with unequal baseline scores.
It also reports Pearson and Spearman correlations with recorded times, with
and without the 80-minute puzzle. These correlations are secondary descriptive
checks, not an objective used to select the penalty or divisor. Reference
puzzles are excluded from random-sample calibration. The plot title currently
assumes 1,000 random puzzles and 67 eligible played puzzles.

## Suppose contradictions

```sh
deno run --allow-read=logos.js analysis/suppose-contradictions.js > failures.jsonl
deno run --allow-read=logos.js analysis/suppose-contradictions.js --extreme > extreme-failures.jsonl
deno run --allow-read=logos.js analysis/suppose-contradictions.js --extreme --seeds 100 --sample 16 --max-steps 2000 > sampled-failures.jsonl
```

The survey tries every available wrong placement and removal of a correct tile
at the opening position and after exhausting ordinary deductions. It verifies
returned explanations by replaying their deductions and assumption scopes.
Pass hexadecimal seeds to replace the default sample. Totals go to stderr;
stdout contains JSON records for positions that exclude the solution but have
no explanation within the current search and walkthrough limits. Each record
includes the seed, mode, move, domains, and placements needed to reproduce it.

Use `--sample N` to select up to N distinct moves per seed, balanced between
opening and deduced positions and between wrong placements and correct-tile
removals. Sampling is deterministic for each seed. This explores single wrong
moves from those two boards, not arbitrary histories of tentative moves.
`--seeds N` replaces the default seed list with a deterministic sequence and
continues until N eligible puzzles have been examined (skipping seeds without
an Extreme variant). It cannot be combined with explicit seeds. `--max-steps N`
overrides the default 2,000-step walkthrough limit without changing the game's
limit or the solver's other search limits. The final summary includes the
number of seeds with failures, the longest proof, and median, 95th-percentile,
and worst search times; timings exclude puzzle generation and proof validation.

For a catalogue of the two-clue deduction mechanism, observed type families,
and a worked trace of `28311466`, see [TWO-CLUE.md](TWO-CLUE.md). To inspect
all ten search routes for particular Extreme puzzles:

```sh
deno run --allow-read=logos.js analysis/two-clue-catalogue.js 28311466
```

## Synthesized clues

```sh
analysis/synthesis f80b5ea7
analysis/synthesis --extreme a54643f4
analysis/synthesis game.json another.json
analysis/synthesis --sample 2000
analysis/synthesis --extreme --sample 1000
```

The standalone experiment looks for familiar clue shapes implied by two or
three printed clues. It joins all legal column assignments, enforcing row
uniqueness. It ignores givens, pencil marks and the solution. Sources must
be connected through shared rows. Every result must hold in every assignment,
and dropping any one source must admit a counterexample. A different set
of clues may give another proof of the same result.

For version 1 histories with a fixed clue set, the tool checks the board
before each move. It skips moves explained by a single printed clue, Apply
replays and rejection moves. A match requires one reduction from a synthesized
clue, including automatic consequences in that row. `via row` marks moves on
tiles outside the synthesized clue. Consecutive moves with identical sets of
explanations share a heading. The availability numbers give the earliest
board after which the explanation remained valid for each move in order.
Explanations are sorted by source count, whether they name the tile, then
recency for the first move. They describe possible reasoning.

The sample commands count puzzles containing each family and individual
proofs, with one example per family. Both use the same deterministic seed
stream, skipping seeds without an Extreme variant for the second command.
Selected puzzle counts from these runs follow.

| Sources | Result | Ordinary (2,000) | Extreme (1,000) |
|---|---|---:|---:|
| Same column and triple | Triple | 1,914 | 944 |
| Two triples | Same column | 859 | 367 |
| Three triples | Triple | 714 | 290 |
| Three triples | Same column | 334 | 123 |
| Two adjacent pairs | Triple | 126 | 53 |

The distinction between possible and useful is substantial. In nine local
exports, 25 of 26 matched moves had a two-source explanation. In the one
remaining case, move 38 of `6cd6f89c`, the clues D — ÷ — − and − — V — √
put D and √ two columns from −. F shares √'s column, so D cannot be there.
The two triples must extend in opposite directions, giving V — − — ÷.
Neither V nor ÷ could occupy column 1, ruling out − in column 2.
