# VERIFY.md — MoodReel Verification

## Install

```bash
npm install
```

## Environment Setup

```bash
cp .env.example .env
```

Set server-only `TMDB_API_KEY` in the ignored `.env`. The Vite server and
the production deployment provide the same-origin `/api/tmdb` route; the
browser does not accept keys. Use deterministic Playwright fixtures instead
of a real key when running automated checks.

## Run (Dev)

```bash
npm start
```

## Build

```bash
npm run build
```

## Automated Verification

```bash
npm run verify
npm run typecheck
npm run format:check
npx playwright install chromium webkit
npm run test:e2e
```

The `/tonight` E2E decision-flow test uses deterministic TMDB mocks from `e2e/fixtures/tmdb.js`; it does not require a real TMDB key. Any deliberately live smoke checks need the server-only `TMDB_API_KEY`.

## iOS Compile Check

```bash
xcodebuild -project ../MoodReel-iOS/MoodReel.xcodeproj \
  -scheme MoodReel \
  -destination 'generic/platform=iOS Simulator' \
  -configuration Debug \
  build CODE_SIGNING_ALLOWED=NO
```

## Manual Smoke Checklist

- Fresh install / no API key: clear local storage, launch app, confirm the deployment configuration message; Profile has a connection test, not key entry.
- Valid API key: set server-only `TMDB_API_KEY`, restart the server, then reload Discover.
- Route smoke: open `/`, `/tonight`, `/watchlist`, `/stats`, `/calendar`, `/profile`, `/achievements`, and `/404`.
- Mood flow: enter mood -> recommendations grid appears.
- Tonight Mode route: open `/tonight`, enter a vibe, choose time/context/services, click `Find Tonight's Picks`, and confirm Safe Bet / Best Match / Wild Card render with explanations.
- Mocked Tonight E2E: run `npm run test:e2e -- --project=chromium --grep "tonight mode returns three explained mocked picks"` and confirm the three slots render from fixtures.
- Home Tonight Mode: choose a “What kind of night is it?” preset and confirm Safe Bet / Best Match / Wild Card render with explanations after a mood search.
- Constraint chips: toggle under 90, streaming now, family friendly, no horror, hidden gem, high rating, newer, classic, low commitment, and wild card; confirm ranking/filter copy updates without crashing.
- Pick Between These: compare the three Tonight picks, confirm best-for-tonight/safe/wild reasons, pick one shortlist title, confirm it locks and saves, and swap another out on Home.
- Search: title search works in both “within mood results” and “search all” modes.
- Details: open a title and confirm metadata, cast, and similar titles render.
- Trailer fallback: if no trailer, fallback message is shown (no crash).
- Watchlist persistence: add/remove, refresh page, and verify saved items persist.
- Provider display: provider badges show on cards; details page groups stream/rent/buy when available.
- Provider filters: “My Services” selection filters results when provider data is available; `/tonight` services-only excludes known unavailable titles.
- Region selection: change region in Profile and confirm providers update.
- Taste profile: like/dislike impacts ranking; hidden titles show when toggled.
- Shareable link: “Copy link” includes mood, filters, search query, region, and services.
- Mobile viewport: verify touch targets, bottom navigation, Tonight chips, and Pick Between These stack cleanly.
- Reduced motion: enable reduced motion and confirm large transitions/shortlist hover motion are suppressed.
- Offline/cached behavior: disconnect network after prior use and confirm cached/offline banner behavior is understandable.
