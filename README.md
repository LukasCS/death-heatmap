# Death Heatmap

A browser platformer with five levels, a design document, and playtest telemetry that shows where players die and why each level was changed.

- **Game:** `index.html`, plain JavaScript and a canvas, no libraries. Run, jump, hold for a higher jump, avoid spikes, pits and saw blades.
- **Telemetry:** 40 simulated playtesters, 10 attempts each, on every version of every level: 400 attempts per version, 5,600 in total. Every death is stored with its position and cause.
- **Heatmaps:** one picture per level version in `heatmaps/`, and a report page (`heatmap.html`) that puts the versions of each level side by side.
- **Design document:** [`docs/DESIGN.md`](docs/DESIGN.md): the goals, the rules, and for each level what the data showed, what was changed, and whether the change worked.

**Important:** the playtesters are bots, not people. They plan their moves through the real game rules and then press the buttons with a random timing error (larger for "newcomers", smaller for "experts"), and they cannot see hazards outside their view. They are a model of human error, not a measurement of it. The game also records the deaths of whoever plays it, in the same format, so real playtests can be added.

## Results

Completion rate = attempts that reached the flag, out of 400. "Busiest spot" = the 3 by 3 tile area holding the most deaths.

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

What the numbers led to, in short (details in the design document):

- **First Steps:** a spike 2 tiles after a gap made both a short and a long jump fatal; half the v1 deaths were there. Moving the spike raised completion from 38.8% to 70.8%. A wider stepping platform (v3) changed nothing and was not shipped.
- **Down the Well:** 90% of v1 deaths came from walking off the last ledge onto spikes. Moving them 2 tiles fixed it, and made this the easiest level, so it moved to second place in the play order.
- **Low Ceiling:** a spiked ceiling left almost no room for the hop over a floor spike (90% of deaths). Raising the ceiling one tile: 19.3% to 50.2%.
- **Saw Yard:** needed three changes. A saw moving inside a gap was the wall; making it slower (v2) barely helped; moving it onto flat ground (v3) and slowing the saws (v4) took completion from 20.0% to 36.7%.
- **Final Run:** the same ceiling squeeze as Low Ceiling, fixed the same way: 18.0% to 37.0%.

Heatmaps of the first and shipped versions (same colour scale per level):

| Level | First version | Shipped version |
|---|---|---|
| First Steps | ![L1 v1](heatmaps/L1-v1.png) | ![L1 v2](heatmaps/L1-v2.png) |
| Down the Well | ![L3 v1](heatmaps/L3-v1.png) | ![L3 v2](heatmaps/L3-v2.png) |
| Low Ceiling | ![L4 v1](heatmaps/L4-v1.png) | ![L4 v2](heatmaps/L4-v2.png) |
| Saw Yard | ![L2 v1](heatmaps/L2-v1.png) | ![L2 v4](heatmaps/L2-v4.png) |
| Final Run | ![L5 v1](heatmaps/L5-v1.png) | ![L5 v2](heatmaps/L5-v2.png) |

## Run it

Needs Node.js 18 or newer. No packages to install.

```
npm run serve
```

Then open http://localhost:8080/ to play and http://localhost:8080/heatmap.html for the report. (The pages use JavaScript modules and load the telemetry files, so they need a web server; opening the file directly does not work.)

Controls: arrow keys or A and D to move; Space, W or Up to jump (hold for higher); R to restart; H to show or hide the heatmap; Enter after the flag for the next level. The level menu also lists every tested version, so you can play v1 and feel the difference.

## Repeat the playtest

```
node tools/playtest.mjs          # all versions: 100 s on 4 CPUs (laptop, Docker)
node tools/playtest.mjs L2 4     # one level version
node tools/heatmaps.mjs          # redraw heatmaps/
node tools/report.mjs            # rewrite the results tables in README.md and docs/DESIGN.md
```

The runs are seeded, so they reproduce the same numbers: run again on a laptop on 2026-12-11, all 14 telemetry files, the summary, the heatmaps and both results tables came out byte for byte the same.

## Check

```
node scripts/check.mjs
```

Checks that every level version parses and can be finished by a bot with no timing error; that every telemetry file has 400 attempts and that sample attempts replay to exactly the recorded death; that every heatmap exists at the right size; that the results tables in this README and the design document match the telemetry; that the pages and modules are served; and that the game code moves the player, kills them on a spike and saves that death (run against a small stand-in for the browser).

## See it run

```
python tools/see_it_run.py
```

Needs Docker, Playwright and Chrome. It runs `scripts/check.mjs` and the whole playtest again in Docker and compares the output byte for byte, then plays the game in Chrome with real key presses: the right arrow moves the player, walking on without jumping kills them on the first spike, the death is counted and saved in the browser, H shows the heatmap, Space jumps. Then the report page: 5 tables, 14 of 14 heatmap images loaded. 12 of 12 on 2026-12-11.

![The game in Chrome after one death, with the heatmap shown](docs/game.png)

## Files

| Path | What it is |
|---|---|
| `index.html`, `src/game.js` | The game: drawing, keyboard, saving your deaths, heatmap overlay |
| `src/engine.js` | Game rules shared by the game and the bots |
| `src/levels.js` | Every version of every level as text maps, and which version ships |
| `src/bot.js` | The simulated playtesters |
| `src/heat.js` | Draws a level and its death heatmap into pixels |
| `tools/playtest.mjs` | Runs the playtest and writes `telemetry/` |
| `tools/heatmaps.mjs`, `tools/png.mjs` | Write `heatmaps/*.png` |
| `tools/report.mjs` | Writes the results tables into the documents |
| `tools/serve.mjs` | Small local web server |
| `heatmap.html` | Report page |
| `telemetry/` | Raw deaths per level version, and `summary.json` |
| `docs/DESIGN.md` | Design document |

## License

MIT
