# Oh Hell Score Keeper

Keeps score for the card game Oh Hell, for 3 to 8 players. You play with real cards; one
person runs this on a phone. Plain HTML, CSS and JavaScript: no build step, no login, no
backend. Everything is saved on the device and it works offline after the first visit.

Online: <https://michaelsturrup.com/oh-hell/>

## Run and test

```sh
npm install
npm run serve     # http://localhost:8000/oh-hell/
npm run lint
npm test          # the rules, then the app in a phone-sized Chromium, served from /oh-hell/
```

If Playwright can't find a browser, run `npx playwright install chromium`.

## Files

| File | What it is |
| --- | --- |
| `js/engine.js` | The rules: rounds, hook rule, scoring, standings. No page, no storage |
| `js/store.js` | Saved games and undo, in `localStorage` keys starting with `ohhell_` |
| `js/app.js` | The screens |
| `js/theme.js` | Sets dark or light before the page paints |
| `sw.js` | Offline support, limited to `/oh-hell/` |

Totals are never saved. They are worked out from the bids and tricks each time, so a
corrected round fixes every later total.

## Deploy

Same as the other games: this repository has its own GitHub Pages site and no CNAME file,
and the domain serves it at `/oh-hell/` because the repository is named `oh-hell`.
**Settings > Pages > Source** must be **GitHub Actions**. Every push to `main` runs Tests,
and Deploy publishes it if they pass. A phone that has the old version picks up the new one
the next time or two it opens the app, never in the middle of a hand.
