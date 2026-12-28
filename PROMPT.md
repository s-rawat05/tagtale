# Tagtale — complete build prompt

Paste everything below the line into an AI coding tool (Claude Code, Cursor, v0, Lovable, etc.) to rebuild Tagtale from scratch. It describes the product, the data pipeline, the rules, the UI and the deployment, so the tool doesn't have to guess.

---

## 1. What to build

Build **Tagtale**, a web app that tells people everything the tags on a piece of clothing say — for thrifted and new clothes. The user uploads up to 4 photos (brand label, care or MRP/price tag, the whole garment, a logo or style-code close-up). The app returns a report covering:

- **Identity:** brand, sub-brand/line, the exact retail product (name, colourway), style/article code, barcode, item type, colours
- **Brand facts:** the brand's home country, headquarters, year founded, founders, parent company, official website
- **Manufacturing:** "Made in" country, manufacturer / marketer / importer (Indian MRP tags), address on the tag, RN / CA / WPL registration numbers
- **Material, size, care:** fibre content, size and size system, care instructions decoded from words or symbols
- **Age:** an exact manufacture date if printed; otherwise an estimated era from documented tag-history rules; product release season from the web
- **Price:** MRP on the tag (exact); listed price from a product page; otherwise a new-price range and a second-hand value range, clearly marked "AI estimate"
- **Condition:** visible wear seen in the photo
- **Authenticity:** an evidence report with a cautious verdict — `Consistent`, `Red flags` or `Can't tell` — never "100% original"

**The core rule: nothing is made up.** Every field carries a source: `tag` (printed text, with the exact quote and photo number), `wikidata`, `web` (with the URLs the search returned), `rule` (with the rule's reason), `seen` (observed in the photo, not printed) or `none` (shown as "Not found"). The AI only reads tags; it never supplies facts from its own knowledge. The summary paragraph is built from the fields with a template, not written by a model.

## 2. Stack

- Next.js (App Router, TypeScript), deployed on Vercel
- Vercel AI SDK (`ai` package) through **Vercel AI Gateway** — on Vercel it authenticates automatically with OIDC, so no API key is needed in production; locally use `AI_GATEWAY_API_KEY`
- Vision model for reading tags: `google/gemini-3.7-flash` (configurable with `VISION_MODEL`)
- Web-search model for finding the product: `perplexity/sonar` (configurable with `SEARCH_MODEL`); read citations from `result.sources`
- No-card fallback: if `GOOGLE_GENERATIVE_AI_API_KEY` is set (free Google AI Studio key), use `@ai-sdk/google` with `gemini-3.5-flash-lite` (override with `GOOGLE_MODEL`) for tag reading, and the same model with the `google.tools.googleSearch({})` tool for the product search
- Wikidata public API for brand facts (no key; send a descriptive `User-Agent`)
- `zod` for schemas, `lucide-react` for UI icons
- Fonts self-hosted with Fontsource: **Instrument Serif** (regular + italic) and **Inter Tight Variable**
- No database. Photos are never stored.

## 3. Backend pipeline — `POST /api/analyze`

Request: `{ images: [{ dataUrl: "data:image/jpeg;base64,...", hint: "Brand label" }] }`, 1–4 images, JPEG/PNG/WebP, each data URL under ~2.8 M characters. Add a simple in-memory rate limit (e.g. 12 scans per IP per 10 minutes). Respond with a **streamed NDJSON** body so the UI can show real progress:

```
{"type":"step","step":"extract"}
{"type":"step","step":"brand"}
{"type":"step","step":"product"}
{"type":"step","step":"dating"}
{"type":"step","step":"checks"}
{"type":"step","step":"done"}
{"type":"report","report":{...}}
```
or `{"type":"error","message":"..."}` with a plain-language message (e.g. AI Gateway not configured, out of credits).

### Step 1 — Read the tags (vision model, structured output)
Call `generateText` with `Output.object({ schema })`, temperature 0. Send each photo as a `file` part with its media type, preceded by a text part "Photo N (the user says this shows: …)". System prompt rules: transcribe only visible text; never use outside knowledge; null when unreadable; `made_in` only from a "Made in / Product of / Country of origin" line; quotes must be exact; garment type, colours, condition and logo are observations; red flags only for concrete visible problems.

Read the brand name in full, every word as printed. Schema fields (all nullable or arrays): `photos[] {photo, kind, readable, transcription}`, `tag_status` (intact | partly_cut_or_faded | missing_or_unreadable), `brand {value, quote, photo}`, `line_or_subbrand`, `logo_on_garment`, `garment_type`, `colors[]`, `made_in {value, quote, photo}`, `fibres[] {fibre, percent, part}`, `size {value, system, quote}`, `rn_number`, `ca_number`, `wpl_number`, `style_code {value, quote, photo}`, `barcode_digits`, `care {has_symbols, has_words, instructions[]}`, `union_label_text`, `address {text, country, us_zip: none|5-digit|zip+4|not_us}`, `website_on_tag`, `qr_code_present`, `india {mrp, mfd_or_packed, marketed_by, manufactured_by, imported_by, customer_care, mentions_gst}`, `condition_notes[]`, `price_estimate {currency, new_low, new_high, secondhand_low, secondhand_high, basis}` (the ONLY field where general knowledge is allowed; shown as "AI estimate"; centre on the MRP if printed; null if the brand is unknown), `red_flag_observations[] {note, photo, severity: minor|major}`.

### Step 2 — Brand facts (Wikidata), in parallel with step 3
1. `wbsearchentities` for the full brand name (language en, limit 25). Accept a hit only if its label or matched alias is the same name after removing noise words (co, inc, ltd, pvt, clothing, apparel, india…) **and** its description is about clothing (cloth, fashion, apparel, garment, -wear, footwear, denim…). Generic words like "brand" or "company" don't count, so "Bonkers Corner" never becomes "Bonkers" the candy. If the quick search fails, try a CirrusSearch full-text query with fashion words, with the same rule. No match → "Not found", or a sourced web lookup when search is on.
2. `wbgetentities` for the item's claims: P495 country of origin, P17 country, P159 headquarters, P571 inception (year), P749 parent organisation, P127 owned by, P112 founders, P856 website.
3. Resolve the referenced Q-ids to English labels in one more `wbgetentities` call.
4. Brand's home country = P495, else P17. Link every brand field to `https://www.wikidata.org/wiki/<QID>`.

### Step 3 — Find the exact product (web search)
Only if a brand was read. Prompt `perplexity/sonar` with the brand, line, style code (search it exactly), item type, colours and barcode; ask for one JSON object: `match` (exact | likely | none), `product_name`, `style_code`, `colorway`, `release`, `release_year`, `original_price`, `product_url`, `note`. "exact" = a page shows the same style code or barcode. Parse the first JSON object in the text. Collect `result.sources`. If there are no sources, force `match = none`. Only keep a `product_url` that appears in the returned sources. Mark "likely" matches as low confidence.

### Step 4 — Estimate the era (deterministic rules)
Each rule returns `{from?, to?, confidence, reason}`. If an Indian tag prints a manufacture/packing date, parse month/year ("08/2024", "Aug 2024", "07-23") and use it as an exact date. Otherwise collect:

- GST mentioned on the price tag → from 2017 (high)
- "Made in" a country that no longer exists: West Germany → to 1991, USSR → to 1991, Czechoslovakia → to 1993, East Germany → to 1991, Zaire → 1971–1997 (high); Yugoslavia → to 2003 (medium)
- Union labels: UNITE HERE → from 2004; UNITE → 1995–2004; ACTWU → 1976–1995; ILGWU → to 1995 (medium)
- US address: no ZIP → to 1963; 5-digit ZIP → from 1963; ZIP+4 → from 1983 (medium)
- US-market tag (RN/WPL present, made in USA, or US address) with care symbols and no words → from 1999; symbols with words → from 1997 (medium); written care instructions only → from 1971 (low); intact tag with no care info → to 1972 (low)
- US-market fibre content → from 1960 (low); website/email on tag → from 1994 (low); QR code → from 2010 (low); barcode → from 1974 (low)
- Exact product match with a release year → from that year (medium)

Intersect the high/medium rules (max of `from`, min of `to`); use low rules only when nothing stronger exists. If `from > to`, report "Clues disagree" and raise a dating-conflict warning. Labels: "1976–1995", "1997 or later", "Before 1963".

### Step 5 — Authenticity checks (evidence, not a guarantee)
- Tag missing/unreadable or partly cut → info
- Brand on the label vs logo on the garment: agree → pass; disagree → major warning
- Style-code format: Nike `^([A-Z]{2}\d{4}|\d{6})-\d{3}$`, Adidas `^[A-Z]{1,2}\d{4,5}$` → pass, or a minor warning if it doesn't fit (may be misread)
- Exact web match → pass (with links); style code present but not found → info (not a red flag)
- Dating conflict → minor warning
- RN number → info with a link to the FTC RN database (`https://rn.ftc.gov/Account/BasicSearch`); note that fakes copy real RNs
- Each vision red-flag observation → warning with its severity

Verdict: no brand or unreadable tags → `cant_tell`; any major warning or ≥ 2 warnings → `red_flags`; ≥ 2 passes and no warnings → `consistent`; otherwise `cant_tell`. Always show the disclaimer that tags can be copied and expensive items need a professional authenticator.

### Step 6 — Assemble the report
Sections: What it is · About the brand · Where it was made · Material, size and care · How old it is · Price · Condition. Every field: `{label, value | null, source, evidence?, links?, confidence?, optional?}`. Optional fields (sub-brand, colourway, barcode, founders, HQ, website, India-only fields, address, RN/CA/WPL, release, MRP) are hidden when empty; core fields show "Not found". Also return 7 highlight cards (Brand, Brand from, Made in, Era, Material, Product, Authenticity), the checks, the era with its rule hits, the per-photo transcriptions and pipeline warnings. Build the summary from fields with a template (use "the United States", "the United Kingdom" etc.).

## 4. UI — design direction

The look is inspired by a playful, high-contrast holiday microsite: a deep wine-black stage with a red radial glow, giant italic serif type, blush paper sections, floating pill controls, a curved card carousel and a red spotlight stage. Don't copy any existing mascot or artwork; use the original "Tally" tag mascot described below.

**Tokens**
- Colours: wine `#1A0A0E`, wine-2 `#2B1016`, ember `#E5322D`, coral `#F2785F`, rose `#F5CFC7`, blush `#FCEDEA`, bone `#FFF4F0`, ink text `#2A1014`
- Type: Instrument Serif italic for the wordmark, card labels and section titles; Inter Tight 700 with −0.05em tracking for big headlines; Inter Tight 400–600 for body
- Headline pattern: two lines of tight bold sans + a third line in italic serif with an ember→coral→pale-rose gradient

**Page structure (single page, centred composition)**
1. **Outer frame:** body is a coral-to-red vertical gradient; the site sits in a rounded (28px) card with 24px margins and a thin top bar outside it (bookmark icon + "Tagtale" left, "Source on GitHub ♥" right). Full-bleed on mobile.
2. **Floating chrome (sticky pills):** left "Tagtale · Scan a piece"; centre theme switch "( Ink ) [toggle] ( Blush )" with a pink-orange gradient track; right "How sources work". Blush theme flips the dark sections to a blush palette. Persist the choice in localStorage inside try/catch and set it before paint with a tiny inline script.
3. **Hero (dark):** giant italic serif wordmark "Tag ✶ tale" across the width under a red radial glow. Centre mascot **Tally**: an SVG hang tag with a pointed top, eyelet and red string loop, wine body with a red rim light and dashed stitching, two big amber eyes with highlights (they blink), pink cheeks, a smile, and "100% sourced" printed in italic serif. Tally overlaps the bottom of the wordmark and a hairline strip ("+ reads thrifted and new tags +" / "+ every answer sourced +"). Below, a slow marquee of dark rounded tiles, each with a glossy red badge holding a laundry-care symbol (wash 30°, iron, no bleach, dry clean, tumble dry, dry flat, tag, needle) and an italic serif caption.
4. **Scan section (blush):** floating glossy 3D-style squircle tiles with care symbols around the headline "every label / tells a / *whole story*", a one-paragraph lede, then a white scanner card with four dashed photo slots (Brand label – Needed; Care or price tag – Recommended; Whole piece – Optional; Logo or code – Optional). Click or drag photos in; multiple files fill empty slots in order. Accept JPEG, PNG, WebP and HEIC/HEIF (`accept="image/*,.heic,.heif"`). Decode with `createImageBitmap`; if that fails (HEIC outside Safari), lazy-load `heic-to/next` and convert with `heicTo({ blob, type: "bitmap" })`, showing "Preparing your photo…" meanwhile. Shrink photos in the browser to 1600px JPEG (quality 0.85) before upload. CTA pill "Read the tags" with a white circular knob holding an arrow. While working, replace the button with a live checklist driven by the stream: Reading the tags → Looking up the brand → Searching for the exact product → Working out the era → Checking for red flags.
5. **Results (blush):** headline "here's what / the tags say / *and how we know*", the summary, then an **arc carousel** of highlight cards — cards rotate around a pivot ~1150px below (13° apart), the active card is full colour on a wine gradient, inactive cards are greyscale, with an italic serif label pill "( Brand )", a big value and a source chip; prev/next buttons and arrow-key support; a caption below. Then a two-column grid of white section cards with rows (label | value + source chip + evidence + links), a full-width "Original or first copy?" card with the verdict word, the checks list (pass/warn/info icons), the disclaimer, and a collapsible "What the tags say, word for word" transcript. Finish with "Scan another piece".
6. **Sources stage (dark):** red spotlight with faint conic light beams and four-point sparkles; headline "nothing here / is guessed / *every answer has a source*"; a lede explaining sources; a 3-column legend of the six source chips with one line each; CTA "Scan a piece".
7. **Footer:** concentric arcs (ember band, dark-red band, then the page colour) like a planet horizon; heart; "made for / thrift hunters"; a one-line note that it's a hackathon build, not a certificate of authenticity; links.

**Source chip colours:** tag = pale red, Wikidata = lavender, web = pale blue, rule = pale amber, seen = warm grey, not found = dashed outline.

**Motion:** one load moment (wordmark and mascot rise in), the blink, a slow marquee and the carousel rotation. Respect `prefers-reduced-motion`. Visible focus rings, real buttons, `aria-live` for progress and the carousel caption, responsive down to 360px.

## 5. Copy rules
Plain, sentence-case, active voice. Errors say what happened and what to do ("That file isn't a photo. Add a JPEG or PNG of the tag."). Never claim certainty about authenticity.

## 6. Deploy
Push to GitHub, import the repo into Vercel (framework: Next.js). AI Gateway works through OIDC on Vercel — no key needed — but Vercel only releases the free AI Gateway credit after a card is added to the team. Without a card, set `GOOGLE_GENERATIVE_AI_API_KEY` instead. Optional env vars: `VISION_MODEL`, `SEARCH_MODEL`, `GOOGLE_MODEL`. Set the function `maxDuration` to 60 seconds. Show a plain-language error in the UI when the AI provider isn't set up or is out of credit.

## 7. Automated tests
Vitest unit/API tests for the era rules, checks, report assembly, product-link validation, Wikidata matching (mocked fetch), the pipeline (mocked AI via `MockLanguageModelV4` from `ai/test`) and the route's validation and rate limit. Playwright browser tests on desktop and mobile with `/api/analyze` mocked: upload, HEIC conversion, progress, report, carousel, errors, theme, overflow, reduced motion, keyboard focus. GitHub Actions runs all of it on every push.

## 8. Test before demo
Collect 20+ garments with known answers (new clothes with receipts, vintage pieces dated by someone who knows). Measure: brand read correctly, "Made in" read correctly, the true year inside the predicted era range (and how wide the range is), and the false-accusation rate (genuine items flagged as red flags). Show these numbers in the pitch.
