# Testing Tagtale

## Run the tests

```bash
npm test                 # unit + API tests (Vitest), no network, no AI calls
npm run build
npm run test:e2e         # browser tests (Playwright) on desktop and mobile
                         # first time: npx playwright install chromium
                         # or use a local Chrome: CHROME_PATH=/path/to/chrome npm run test:e2e
```

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, build and browser tests on every push.

## What's covered

### Unit and API tests — `tests/unit` (65 tests)

| Area | What's checked |
|---|---|
| Era rules (`dating.test.ts`) | Month/year parsing ("MFD: 08/2024", "Aug 2024", "07-23", "March '19"); printed dates win; GST → 2017+; countries that no longer exist; union label + ZIP intersection; US-only care-symbol rules; contradicting clues flagged; weak hints only when nothing stronger; no clues → no estimate; web release year |
| Authenticity (`authenticity.test.ts`) | Unreadable tags → can't tell; label vs logo mismatch → red flags; three passing checks → consistent; Nike and Adidas style-code formats; one vs two small irregularities; unlisted codes aren't red flags; RN links to the FTC; dating conflicts warn |
| Report (`report.test.ts`) | Exact quote + photo number on tag fields; missing core fields say "Not found", empty extras are hidden; Wikidata links, including facts taken from a parent company; web details only for real matches, "likely" marked low confidence; template summary wording; **every filled field has a source and every empty one has none** |
| Product search (`product.test.ts`) | Exact match parsed; a link the search didn't return is replaced with a real source; no sources → no match; non-JSON replies; impossible years and "null" strings dropped |
| Tag reading (`extract.test.ts`) | Each photo sent as an image with its hint; structured answer parsed; non-images rejected; answers that don't fit the schema fail loudly |
| Wikidata (`wikidata.test.ts`) | Picks the clothing brand over same-name things ("Gap"); full-text fallback for common words ("Zara"); nothing brand-like → null; gaps filled from the parent company ("Levi's" → Levi Strauss & Co.); preferred-rank values first, deprecated skipped; User-Agent sent |
| Pipeline (`pipeline.test.ts`) | Progress steps in order; lookups skipped without a brand; failed lookups become warnings, not crashes; AI errors turned into plain messages (no card, no auth, no credit, unknown) |
| API route (`route.test.ts`) | Rejects bad JSON, no photos, more than 4, wrong file types, oversize photos; streams NDJSON; trims hints; rate limit kicks in on the 13th scan in 10 minutes |

### Browser tests — `tests/e2e` (14 scenarios × desktop and mobile)

Home page content · add/remove photos · non-photo file error · full scan with real progress, upload shrunk to JPEG ≤ 1600 px, 7 highlight cards, 8 report cards, verdict and source links · arc carousel by buttons and arrow keys · transcript and "Scan another piece" · AI setup error with retry · rate-limit message · theme switch remembered after reload · no sideways overflow · reduced motion stops the marquee · keyboard reaches the photo slots with a visible focus ring · **iPhone HEIC photo converted in the browser and uploaded as a 1200×1600 JPEG** · broken HEIC file gets a clear message.

The AI and the web are mocked in these tests, so they check the app, not the models.

### Audit — Lighthouse 12 (production build)

| | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Desktop | 100 | 100 | 100 | 100 |
| Mobile (throttled 4G) | 95 | 100 | 100 | 100 |

The 3.2 MB HEIC converter is split into its own chunk and only downloads when someone adds a HEIC photo.

### Live deployment checks

- Production builds and deploys from `main` on Vercel.
- On Vercel, the app authenticates with AI Gateway without a key (confirmed in the runtime logs).
- Live Wikidata lookups returned the right brand for Zara (Spain), H&M (Sweden), Levi's (United States, via Levi Strauss & Co.) and Allen Solly (India).

## Not tested yet: real photos through the real AI

This needs the AI switched on (a card on the Vercel team for AI Gateway credit, or a free `GOOGLE_GENERATIVE_AI_API_KEY`). Once it is, run this before the demo and put the numbers in the pitch:

| # | Item | Truth (brand / made in / year) | Brand read? | Made in read? | True year in era range? | Range width | Verdict | Genuine item flagged? |
|---|---|---|---|---|---|---|---|---|
| 1 | | | | | | | | |
| 2 | | | | | | | | |

Use 20+ items: new clothes with receipts (known truth), a few vintage pieces dated by someone who knows, at least one cut tag, and at least one known first copy. Report brand accuracy, "Made in" accuracy, era hit rate and average range width, and how often genuine items were flagged.
