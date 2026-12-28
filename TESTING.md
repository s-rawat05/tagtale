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

### Unit and API tests — `tests/unit` (81 tests)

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

## Live tests: real photos through the real AI

Run on the production site (28 Dec 2026) with the free Google AI Studio key, using freely licensed label photos from Wikimedia Commons fed through the real upload box.

| Photo | What Tagtale returned | Correct? |
|---|---|---|
| Levi's 505 leather patch ("Levi's 505 label.jpg", Oleg Yunakov, CC BY-SA 4.0) | Brand Levi's (quoted "LEVI STRAUSS & CO."), line 505, size W36 L34, black jeans; brand from the United States, HQ San Francisco, founded 1853, founder Levi Strauss (via parent company on Wikidata); Made in / era: not found; verdict Can't tell | Yes — the patch shows no origin or date, so "not found" is right |
| Zara label, 2 photos ("HK clothing brand label ZARA August 2021 SS2.jpg" and "… SS2 02.jpg", CC BY-SA 4.0) | Brand ZARA, made in China (quoted), 100% silk, size M (quoted "EUR M USA M MEX 28"), black blouse; brand from Spain, founded 1975, founder Amancio Ortega, parent Inditex; product not searched (no style code); verdict Can't tell | Yes, except Wikidata lists Perpignan as headquarters (Zara is based in Arteixo, Spain) — a Wikidata data issue, linked in the report so it can be checked |

### What the live tests caught (and what changed)

1. `gemini-2.5-flash` is closed to new Google AI Studio keys → default changed to `gemini-3.5-flash-lite`.
2. The free AI Studio tier allows **20 requests a day** for this model and **no Search grounding**, so the product search failed with a quota error → the app now searches only when the tag has a style code or barcode, and explains quota errors in plain words.
3. The model repeated a photo entry for a single photo → extra or invented photo entries are now dropped.
4. Risk spotted: jeans patches print "San Francisco, Cal." with no ZIP code, which the ZIP rule would date before 1963 → logo and patch place names are now excluded from the address field.

5. A user's "Bonkers Corner" joggers were matched to "Bonkers", a candy brand: the matcher accepted any description containing "brand" and only part of the name → matching now needs the same full name (or alias) and a clothing description; the AI is told to read the whole brand name; unmatched brands say "Not found" (tests cover the candy, cartoon and alias cases).
6. Price estimates added and always labelled "AI estimate"; a printed MRP always wins.

## Still to do before the demo

The free tier's 20 requests a day is about 10–20 scans. For a demo day, add a card on the Vercel team (AI Gateway credit) or set up billing on the Google project; product search needs one of the two.

Then run 20+ items you know the answers for and fill in:

| # | Item | Truth (brand / made in / year) | Brand read? | Made in read? | True year in era range? | Range width | Verdict | Genuine item flagged? |
|---|---|---|---|---|---|---|---|---|
| 1 | | | | | | | | |
| 2 | | | | | | | | |

Use new clothes with receipts (known truth), a few vintage pieces dated by someone who knows, at least one cut tag, and at least one known first copy. Report brand accuracy, "Made in" accuracy, era hit rate and average range width, and how often genuine items were flagged.
