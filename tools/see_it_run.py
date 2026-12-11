"""Checks everything a visitor is told, against the real thing.

    python tools/see_it_run.py                                           see below
    python tools/see_it_run.py https://lukascs.github.io/death-heatmap/  only the published pages

1. In Docker (node:24-bookworm-slim) on a copy of the project: scripts/check.mjs, then the whole playtest again
   (tools/playtest.mjs, heatmaps.mjs, report.mjs) and a byte-for-byte comparison of telemetry/, heatmaps/ and the
   results tables with the committed ones: the seeded runs must give the same numbers.
2. The game in Chrome with real key presses: the level is drawn, holding the right arrow moves the player,
   walking on without jumping kills them, the death is counted and saved in the browser, H shows the heatmap,
   Space makes the player jump.
3. The report page in Chrome: a table per level, every version's heatmap image loaded.

Needs Docker, Playwright and an installed Chrome. Exit code 1 when a check fails.
"""
import functools
import http.server
import pathlib
import re
import subprocess
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
results = []


def check(name, good, detail=""):
    results.append(bool(good))
    print(("ok   " if good else "FAIL ") + name, detail, flush=True)


def docker_checks():
    script = ("cp -r /src /w && cd /w && node scripts/check.mjs > /tmp/check.txt 2>&1; echo \"check exit $?\"; tail -1 /tmp/check.txt;"
              " s=$(date +%s); node tools/playtest.mjs >/dev/null 2>&1 && node tools/heatmaps.mjs >/dev/null && node tools/report.mjs >/dev/null;"
              " echo \"playtest exit $? in $(( $(date +%s)-s )) s\";"
              " n=0; for f in telemetry/*.json heatmaps/*.png README.md docs/DESIGN.md; do n=$((n+1)); cmp -s \"$f\" \"/src/$f\" || echo \"DIFFERS: $f\"; done;"
              " echo \"compared $n files\"")
    ran = subprocess.run(["docker", "run", "--rm", "--cpus=4", "-v", f"{ROOT}:/src:ro", "node:24-bookworm-slim", "sh", "-c", script],
                         capture_output=True, timeout=1200)
    said = ran.stdout.decode("utf-8", "replace")
    passed = re.search(r"(\d+) checks passed, 0 failed", said)
    check("scripts/check.mjs passes", "check exit 0" in said and passed, passed.group(0) if passed else said[-800:])
    took = re.search(r"playtest exit 0 in (\d+) s", said)
    compared = re.search(r"compared (\d+) files", said)
    check("the playtest runs again and gives byte-for-byte the same telemetry, heatmaps and tables",
          took and compared and "DIFFERS" not in said,
          f"5,600 attempts in {took.group(1)} s on 4 CPUs, {compared.group(1)} files the same" if took and compared else said[-800:])


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


PAINTED = """() => { const c = document.getElementById('game'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return seen.size; }"""


def play(page, base, shots):
    problems = []
    page.on("pageerror", lambda e: problems.append(str(e)))
    page.goto(base)
    page.wait_for_function("window.__deathHeatmap && window.__deathHeatmap.state.player")
    page.wait_for_timeout(300)
    level = page.evaluate("() => { const s = window.__deathHeatmap.state; return s.def.name + ' v' + s.def.version }")
    check("the game loads the first shipped level and draws it", page.evaluate(PAINTED) > 4, f"{level}, {page.evaluate(PAINTED)} colours sampled")
    x0 = page.evaluate("window.__deathHeatmap.state.player.x")
    page.keyboard.down("ArrowRight")
    page.wait_for_timeout(700)
    x1 = page.evaluate("window.__deathHeatmap.state.player.x")
    check("holding the right arrow moves the player", x1 > x0 + 20, f"x {x0:.0f} to {x1:.0f}")
    page.wait_for_function("window.__deathHeatmap.state.deaths > 0", timeout=20000)
    page.keyboard.up("ArrowRight")
    death = page.evaluate("window.__deathHeatmap.state.lastDeath")
    check("walking on without jumping kills the player, and the death is counted on the page",
          "Deaths this session: 1" in page.text_content("#deaths"), f"{death['cause']} at x {death['x']}")
    saved = page.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('death-heatmap:')).map(k => [k, JSON.parse(localStorage[k]).length])")
    check("the death is saved in the browser for the heatmap", saved and saved[0][1] == 1, str(saved))
    page.keyboard.press("KeyH")
    page.wait_for_timeout(200)
    check("H shows the heatmap overlay", page.evaluate("window.__deathHeatmap.state.showHeat && !!window.__deathHeatmap.state.heat"))
    if shots:
        page.screenshot(path=ROOT / "docs" / "game.png")
    page.keyboard.press("KeyH")
    page.wait_for_timeout(500)
    y0 = page.evaluate("window.__deathHeatmap.state.player.y")
    page.keyboard.down("Space")
    page.wait_for_timeout(250)
    y1 = page.evaluate("window.__deathHeatmap.state.player.y")
    page.keyboard.up("Space")
    check("Space makes the player jump", y1 < y0 - 10, f"y {y0:.0f} to {y1:.0f}")
    check("no script errors in the game", not problems, "; ".join(problems))


def report(page, base, shots):
    problems = []
    page.on("pageerror", lambda e: problems.append(str(e)))
    page.goto(base + "heatmap.html")
    page.wait_for_function("document.querySelectorAll('#out table').length > 0")
    page.wait_for_function("[...document.images].every(i => i.complete)")
    tables = page.locator("#out table").count()
    rows = page.locator("#out tr.shipped").count()
    images = page.evaluate("[...document.images].map(i => i.naturalWidth > 0)")
    check("the report shows a table per level, the shipped version marked in each", tables == 5 and rows == 5, f"{tables} tables, {rows} shipped rows")
    check("every version's heatmap image loads", len(images) == 14 and all(images), f"{sum(images)} of {len(images)}")
    if shots:
        page.screenshot(path=ROOT / "docs" / "report.png")
    check("no script errors in the report", not problems, "; ".join(problems))


def main():
    url = sys.argv[1] if len(sys.argv) > 1 else None
    static = None
    if not url:
        docker_checks()
        static = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
        threading.Thread(target=static.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{static.server_address[1]}/"
    shots = not url.startswith("https")
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", headless=True)
            play(browser.new_page(viewport={"width": 1280, "height": 800}), url, shots)
            report(browser.new_page(viewport={"width": 1280, "height": 900}), url, shots)
            browser.close()
    finally:
        if static:
            static.shutdown()
    print(sum(results), "of", len(results))
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
