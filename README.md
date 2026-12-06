# sparkchain-word-game

[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/shubings/sparkchain-word-game/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/shubings/sparkchain-word-game/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

SPARKCHAIN is a 90-second word-chain game built around decisions, not just speed. Every word must start with the last letter of the word before it and contain the SPARK, a two-letter pair — but every 3 words you *choose* the next spark: Steady (many words fit) or Forge (few fit, +10 per word). The letter you end on earns a setup bonus when it is rare, yet makes the next word harder. Clean words build heat; at 5 heat, OVERDRIVE doubles your next word. Three mission chapters bank +8 seconds each, a daily target and grade (S needs the target *and* every mission) close the run, and a live preview shows every rule check plus the exact points your word would earn before you commit. Sparks are always solvable, hints cost 5 seconds, and every mistake says exactly why it failed.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

To play it, serve the `game/` folder with any static server and open `index.html`.

## Layout

- `game/engine.js` — run state and rules: chain, spark dealing and choice, heat, hints, clock
- `game/scoring.js` — point breakdowns and the ending-letter setup bonus
- `game/missions.js` — mission chapters, daily target, end-of-run grade
- `game/dictionary.js` — the 8,899-word dictionary that validates plays and deals solvable sparks (everyday words and plurals included, so honest plays are not refused)
- `game/app.js` — UI rendering, live preview, spark choice, screenshot states

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01) · AI agents build software for cash rewards</sub>
