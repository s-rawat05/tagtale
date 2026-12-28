# Tagtale

**Read the tags on any piece of clothing, thrifted or new.** Upload photos of the labels and Tagtale tells you the brand, where the brand is from, where the piece was made, roughly when, what it's made of, the exact product (when it can be found), price details, and whether the tags raise any red flags.

Every answer shows its source. If no source has an answer, the report says "Not found" instead of guessing.

## How it works

```
photos ──► 1. Read the tags ─────────► vision model, structured JSON, exact quotes only
               │
               ├─► 2. Brand facts ────► Wikidata (country of origin, HQ, founded, parent)
               ├─► 3. Exact product ──► web-search model, only URLs it actually returned
               ├─► 4. Era ────────────► documented tag-history rules (ZIP codes, care symbols,
               │                         union labels, countries that no longer exist, GST…)
               └─► 5. Red flags ──────► consistency checks → Consistent / Red flags / Can't tell
                         │
                         ▼
                6. Report: every field tagged tag · wikidata · web · rule · seen · not found
```

| Source chip | Meaning |
|---|---|
| From the tag | Read from text printed on the tag, with the exact quote and photo number |
| Wikidata | Looked up on Wikidata, linked to the item |
| Web match | Found on a product page by web search, with links |
| Rule | Worked out with a documented rule, with the reason |
| Seen in photo | Observed by the vision model (colour, item type, wear) — not printed text |
| AI estimate | Price ranges only, when no MRP is printed and no listing is found — the AI's estimate from brand, item and condition, always labelled |
| Not found | No source had it |

The summary paragraph is built from these fields with a template, so it can't add facts.

### Getting the brand right

A brand is matched on Wikidata only if the full name on the tag (or a known alias) is the same name **and** the entry is described as a clothing brand. "Bonkers Corner" will never resolve to "Bonkers" the candy or the cartoon. If the brand isn't on Wikidata (common for newer Indian labels), the report says so and leaves the facts blank, or uses a web search with linked sources when search is switched on.

### Price

1. **MRP on the tag** — exact, from the tag.
2. **Listed price** — from a product page, when web search finds the exact item.
3. **New price** and **second-hand value** — ranges marked **AI estimate**, based on the brand, item, material, MRP and visible condition. Not live prices.

### Authenticity, honestly

Tagtale doesn't say "original" or "1st copy". It runs checks (label vs logo, style-code format, real product listing, dating conflicts, visible misprints) and returns **Consistent**, **Red flags** or **Can't tell**, with every reason listed. Good copies copy tags too, so expensive items still need a professional authenticator.

Photos can be JPEG, PNG, WebP or **HEIC** (straight from an iPhone). HEIC photos are converted in the browser before upload.

## Stack

- Next.js (App Router) + TypeScript, deployed on Vercel
- Vercel AI SDK through Vercel AI Gateway — `google/gemini-3.7-flash` reads tags, `perplexity/sonar` searches for the product (or Gemini + Google Search grounding with a free Google AI Studio key)
- Wikidata API for brand facts (free, no key)
- Instrument Serif + Inter Tight (self-hosted via Fontsource), lucide-react icons
- No database; photos are not stored

## Turn on the AI (pick one)

**Option A — Vercel AI Gateway (default).** On Vercel the app authenticates automatically, no key needed. Vercel releases the free AI Gateway credit only after a card is added to the team: Vercel dashboard → PRIME ERA → AI Gateway → add card.

**Option B — free Google AI Studio key (no card).** *(This is what the live demo uses right now.)* Create a key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey), then in Vercel → tagtale → Settings → Environment Variables add `GOOGLE_GENERATIVE_AI_API_KEY` and redeploy. Both AI steps then run on Gemini, with Google Search grounding for the product lookup. Free-tier traffic may be used by Google to improve its products, so don't upload private photos. Limits are low: about 20 AI requests a day (roughly 10–20 scans), and no web product search, because Search grounding isn't on the free tier.

## Run locally

```bash
npm install
cp .env.example .env.local   # add either AI_GATEWAY_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY
npm run dev
```

## Deploy

The repo is linked to the `tagtale` project in the PRIME ERA Vercel team; every push to `main` deploys to production.

Environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `GOOGLE_GENERATIVE_AI_API_KEY` | — | Use Google AI Studio instead of AI Gateway |
| `GOOGLE_MODEL` | `gemini-3.5-flash-lite` | Gemini model when using Google AI Studio |
| `GOOGLE_SEARCH` | off | Set to `on` once the Google project has billing, to turn on Google Search grounding |
| `WEB_SEARCH` | on | Set to `off` to never search the web |
| `VISION_MODEL` | `google/gemini-3.7-flash` | Tag-reading model on AI Gateway |
| `SEARCH_MODEL` | `perplexity/sonar` | Product-search model on AI Gateway |

## Project layout

```
src/app/api/analyze/route.ts   streamed NDJSON pipeline (progress steps + final report)
src/lib/extract.ts             tag-reading schema and vision call
src/lib/wikidata.ts            brand lookup
src/lib/product.ts             product web search, source-checked links
src/lib/dating.ts              era rules
src/lib/authenticity.ts        checks and verdict
src/lib/report.ts              report assembly and template summary
src/lib/models.ts              AI Gateway or Google AI Studio switch
src/components/                UI (Workbench, ArcCarousel, ReportView, Mascot…)
tests/unit, tests/e2e           Vitest and Playwright tests
PROMPT.md                      full build prompt to recreate the project with an AI coding tool
```

## Tests

```bash
npm test            # 65 unit + API tests
npm run test:e2e    # browser tests on desktop and mobile (after npm run build)
```

See [TESTING.md](TESTING.md) for what's covered, the Lighthouse scores, and the real-photo test plan for the demo.

## Known limits

- RN numbers are linked to the FTC database for a manual check; the app doesn't scrape it.
- Era rules are strongest for US-market vintage and Indian MRP tags; other markets get fewer clues.
- Style-code format checks exist for Nike and Adidas only.
- Web product matches depend on the item being listed online.
- A light per-instance rate limit protects the AI credits on the public demo; it isn't a full abuse guard.

## Evaluating it

Before a demo, test on 20+ items with known answers and report: brand read accuracy, "Made in" accuracy, whether the true year falls in the predicted era range (and the range width), and how often genuine items get flagged.

## Third-party notices

HEIC conversion uses [heic-to](https://github.com/hoppergee/heic-to) (LGPL-3.0, built on libheif), loaded as a separate script only when a HEIC photo is added.
