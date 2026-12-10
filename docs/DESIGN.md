# Death Heatmap: design document

## 1. What the game is

A short side-scrolling platformer with five levels. You run right, jump over gaps and spikes, and time your way past saw blades. One touch kills; you restart the level at once. A level takes 7 to 14 seconds when played cleanly.

The design question this project answers: **where do players die, and was that death the level's fault?** Every level was built, playtested by simulated players, read as a heatmap, changed, and tested again.

## 2. Design goals

1. **Every death should be readable.** The player should see the hazard that killed them before they commit to a jump.
2. **One new idea per level.** Jumping (1), falling into the unknown (2), low hops under a ceiling (3), timing saws (4), everything together (5).
3. **A difficulty slope.** Completion by the whole tester mix should start near 80% and fall toward about 35% on the last level.
4. **No single wall.** No 3 by 3 tile spot should hold more than half of a level's deaths, unless it is that level's planned final challenge.

## 3. Rules and numbers

All rules live in `src/engine.js` and are shared by the game and the bots.

| Rule | Value |
|---|---|
| Tile | 16 units |
| Steps per second | 60 (fixed) |
| Run speed | 2.4 units per step |
| Jump speed | 7.4 units per step upward, gravity 0.5 |
| Full jump | about 3.4 tiles high, about 4.4 tiles long |
| Short hop | releasing the button early caps upward speed at 2.0 |
| Forgiveness | 4 steps of coyote time (jump just after leaving a ledge), 4 steps of jump buffering |
| Spike hitbox | the pointed half of the tile, 2 units in from each side |
| Saw | radius 7 units, moves on a sine path |
| Stuck | no new progress for 15 s, or 60 s in total, counts as a death called "stuck" (bots only) |

These numbers set what is possible: a 3 tile gap leaves a takeoff window of about 5 steps; 3 spikes in a row need almost a full jump.

## 4. How the levels were tested

`tools/playtest.mjs` runs 40 simulated testers (16 newcomers, 16 regulars, 8 experts), 10 attempts each, so **400 attempts per level version**. Each attempt is one life from the start. Every death is recorded with its position and cause (`spike`, `saw`, `pit`, `stuck`). The run is seeded, so it gives the same numbers every time.

How a tester plays (full detail in `src/bot.js`):

- It tries a list of possible moves through the real game rules for the next 50 steps and picks one that survives.
- Among jumps it prefers the one that still works when pressed up to 3 steps early or late, which is how people aim for the middle of a timing window.
- It then presses the button with a random timing error. The spread of that error is what separates the three groups:

| Group | Press timing spread (steps) | Hold spread (steps) | Saw timing misread (steps) | Sight ahead (tiles) |
|---|---:|---:|---:|---:|
| Newcomer | 2.6 | 3.0 | 7 | 7 |
| Regular | 1.6 | 2.0 | 4 | 9 |
| Expert | 0.8 | 1.0 | 2 | 12 |

- Hazards it cannot see (beyond its sight ahead, or more than 7 tiles above or below) do not exist in its plan.

**These testers are a model, not people.** They show where precise timing is needed and where a hazard is hidden; they cannot tell you whether a level is fun, confusing to read, or ugly. The game records real players' deaths too (section 8).

`tools/heatmaps.mjs` draws each version's deaths as a heatmap in `heatmaps/`. Both versions of a level use the same colour scale.

## 5. Results

All numbers are completion rates from 400 simulated attempts per version. "Busiest spot" is the 3 by 3 tile area with the most deaths.

<!-- results:start -->
| Level | Version | Ships | All testers | Newcomers | Regulars | Experts | Share of deaths at the busiest spot |
|---|---|---|---:|---:|---:|---:|---|
| First Steps (L1) | v1 |  | 38.8% | 24.4% | 38.8% | 67.5% | 50.2% (tiles 48 to 50, pit) |
| First Steps (L1) | v2 | yes | 70.8% | 40.0% | 86.9% | 100.0% | 23.9% (tiles 57 to 59, pit) |
| First Steps (L1) | v3 |  | 68.2% | 35.0% | 85.6% | 100.0% | 25.2% (tiles 57 to 59, pit) |
| Down the Well (L3) | v1 |  | 59.8% | 48.7% | 60.6% | 80.0% | 90.1% (tiles 57 to 59, spike) |
| Down the Well (L3) | v2 | yes | 95.8% | 91.9% | 97.5% | 100.0% | 100.0% (tiles 60 to 62, spike) |
| Down the Well (L3) | v3 |  | 95.3% | 90.0% | 98.1% | 100.0% | 100.0% (tiles 57 to 59, spike) |
| Low Ceiling (L4) | v1 |  | 19.3% | 9.4% | 14.4% | 48.7% | 90.1% (tiles 45 to 47, spike) |
| Low Ceiling (L4) | v2 | yes | 50.2% | 25.6% | 57.5% | 85.0% | 42.7% (tiles 45 to 47, spike) |
| Saw Yard (L2) | v1 |  | 20.0% | 0.6% | 23.1% | 52.5% | 31.3% (tiles 24 to 26, saw) |
| Saw Yard (L2) | v2 |  | 23.0% | 4.4% | 23.1% | 60.0% | 41.6% (tiles 24 to 26, saw) |
| Saw Yard (L2) | v3 |  | 32.0% | 7.5% | 35.6% | 73.8% | 26.1% (tiles 51 to 53, saw) |
| Saw Yard (L2) | v4 | yes | 36.7% | 17.5% | 41.2% | 66.2% | 31.2% (tiles 51 to 53, saw) |
| Final Run (L5) | v1 |  | 18.0% | 3.7% | 14.4% | 53.7% | 23.5% (tiles 51 to 53, spike) |
| Final Run (L5) | v2 | yes | 37.0% | 11.9% | 38.1% | 85.0% | 19.4% (tiles 66 to 68, saw) |
<!-- results:end -->

## 6. What changed in each level, and why

### Level 1, First Steps (L1): teach the jump

- **v1: 38.8% completion, newcomers 24.4%.** Half of all deaths (123 of 245) were falls into the 3 tile gap at tiles 46 to 48. The spike stood 2 tiles after the gap, so a full jump landed on it and testers took shorter jumps that fell short. Two hazards that punish opposite mistakes (too short, too long) left no safe jump. Second spot: 51 deaths on the row of 3 spikes at tiles 80 to 82, which needs almost a full-length jump.
- **v2 change:** spike moved from tile 51 to tile 54, so a full jump over the gap lands on safe ground; spike row cut from 3 to 2.
- **v2: 70.8% completion, newcomers 40.0%.** The gap and the spike row are no longer the busiest spots; the busiest now holds 23.9% of deaths (28 of 117, the stepping platform at tiles 58 to 59).
- **v3 test:** stepping platform widened from 2 to 4 tiles. **68.2%**, no improvement (the difference is within run-to-run noise), so v3 was not shipped. **v2 ships.**
- **Missed target:** 80% was the goal. Deaths in v2 are now spread over every jump instead of one spot, which points at the newcomer timing model as much as at the layout. I left it rather than flatten the level's teaching jumps.

### Level 2 in design order, Down the Well (L3): fall into the unknown

- **v1: 59.8% completion.** On target overall, but **90.1% of deaths (145 of 161)** were on the spikes at tiles 55 to 57 on the bottom floor. Walking off the last ledge carried the player exactly onto them; only a jump from the ledge cleared them. That is a trap the player cannot see coming.
- **Surprise:** the spikes I placed under the long fall (tiles 31 to 33) killed nobody. Running speed carries a falling player past them. The hazard I worried about was harmless and the one I did not worry about was the wall.
- **v2 change:** bottom spikes moved to tiles 58 and 59, 2 tiles, so walking off the ledge lands before them.
- **v2: 95.8%.** The trap is gone, but the level is now the easiest in the game.
- **v3 test:** spikes moved 1 tile back toward the ledge. **95.3%**, no change; not shipped. **v2 ships**, and the level moved earlier in the play order (section 7).
- **Not tested by bots:** bots only move right. Right of the shaft, the upper floor (tiles 33 to 69) is a dead end; a person who jumps over the shaft must walk back. The bots never went there.

### Level 3 in design order, Low Ceiling (L4): short hops

- **v1: 19.3% completion, 90.1% of deaths (291 of 323) at tiles 45 to 47.** Under the long spiked ceiling (tiles 40 to 52) the floor spike needs a hop low enough to miss the ceiling spikes and long enough to clear the floor spike. The window was a few units of height.
- **v2 change:** ceiling raised by one tile over that stretch.
- **v2: 50.2% completion.** Still the busiest spot (154 of 199 deaths split between the ceiling and the floor spike), but it is the level's planned test of short hops, so it stays. **v2 ships.**

### Level 4 in design order, Saw Yard (L2): timing

- **v1: 20.0% completion, newcomers 0.6%.** 185 of 320 deaths (57.8%) were on the saw that moved up and down inside the gap at tiles 24 to 26, the second obstacle of the level. A moving hazard over a pit asks for timing and a jump together.
- **v2 change:** that saw made smaller, slower and higher. **v2: 23.0%**, barely better: the saw still crossed the jump arc (128 saw deaths there), and testers who waited for it fell short into the gap (78 pit deaths).
- **v3 change:** saw taken out of the gap and put on flat ground at tile 19, where waiting is safe. **v3: 32.0%.** No spot now holds more than 26.1% of deaths; the fast saw in the tunnel (tiles 51 to 53) became the busiest.
- **v4 change:** first saw slowed (period 110 to 150 steps), tunnel saw slowed (60 to 90 steps). **v4: 36.7% completion, newcomers 17.5%** (from 7.5%). Experts dropped from 73.8% to 66.2%: the slower tunnel saw gives a longer but rarer opening, which hurt testers who go without waiting. **v4 ships.**

### Level 5, Final Run (L5): everything together

- **v1: 18.0% completion.** The busiest area was the tunnel at tiles 51 to 53: ceiling spikes over a floor spike (125 of 328 deaths), the same short-hop squeeze as Low Ceiling v1, then the 3 spike row at tiles 74 to 76 (58 deaths).
- **v2 change:** ceiling spikes removed above the floor spike (kept at both ends of the tunnel); spike row cut from 3 to 2.
- **v2: 37.0%, on target.** Deaths spread over the gap saw (tiles 66 to 68, 49 deaths), the last spikes and the gaps. **v2 ships.**

## 7. Play order

Design order was L1, L2, L3, L4, L5. After testing, Down the Well (95.8%) was the easiest level and Saw Yard (36.7%) was as hard as the final level. The shipped order follows the measured difficulty while keeping the jump lesson first and the mixed level last:

1. First Steps (70.8%)
2. Down the Well (95.8%)
3. Low Ceiling (50.2%)
4. Saw Yard (36.7%)
5. Final Run (37.0%)

Down the Well breaks the slope (it is easier than level 1). It stays second because it needs no new skill and gives a break after the first level. The next change I would test is a hazard that is visible from above on its bottom floor.

## 8. Real players

The game saves every death of the person playing it (browser local storage), in the same format as the bot telemetry, and shows it on the heatmap overlay (press H). "Download my deaths" exports the file. Real deaths were not collected for this report.

## 9. Limits of this method

- The testers are models. Their timing error is an assumption, not a measurement.
- They only move right and never explore, so dead ends and secrets are untested.
- They do not learn between attempts; a person improves on attempt 10.
- Completion rate is one number; it does not say whether a death felt fair. The heatmap shows where; the notes above say why, and the why is my reading.
