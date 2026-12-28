import { generateText } from "ai";
import type { Extraction } from "./extract";
import type { SourceLink } from "./types";
import { searchModel } from "./models";
import type { BrandFacts } from "./wikidata";

// Step 3: find the exact retail product with a web-search model. The answer is only
// accepted with the URLs the search actually returned, so links can't be made up.

export interface ProductMatch {
  match: "exact" | "likely" | "none";
  productName: string | null;
  styleCode: string | null;
  colorway: string | null;
  release: string | null; // season or year as written on the source
  releaseYear: number | null;
  originalPrice: string | null;
  productUrl: string | null;
  note: string | null;
  sources: SourceLink[];
}

function firstJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

const str = (v: unknown) => (typeof v === "string" && v.trim() && v.trim().toLowerCase() !== "null" ? v.trim() : null);

export async function findProduct(x: Extraction): Promise<ProductMatch | null> {
  const brand = x.brand?.value;
  if (!brand) return null;
  // Without a style code or barcode a search can only guess, and free AI tiers allow very
  // few searches a day, so only search when there's an identifier to match exactly.
  if (!x.style_code && !x.barcode_digits) return null;

  const clues = [
    `Brand: ${brand}`,
    x.line_or_subbrand ? `Line: ${x.line_or_subbrand.value}` : null,
    x.style_code ? `Style/article code printed on tag: ${x.style_code.value}` : null,
    x.garment_type ? `Item: ${x.garment_type}` : null,
    x.colors.length ? `Colours: ${x.colors.join(", ")}` : null,
    x.barcode_digits ? `Barcode: ${x.barcode_digits}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const { model, tools } = searchModel();
  const result = await generateText({
    model,
    tools,
    system:
      "You identify clothing products from tag details using web search. Use only facts stated on pages you found. If no page confirms a value, use null. Reply with one JSON object and nothing else.",
    prompt: `${clues}

Find the retail product this tag belongs to. If a style code is given, search for it exactly.
Return JSON:
{"match": "exact" | "likely" | "none",
 "product_name": string|null,
 "style_code": string|null,
 "colorway": string|null,
 "release": string|null,          // season or year exactly as a source states it
 "release_year": number|null,
 "original_price": string|null,   // launch/retail price with currency, as a source states it
 "product_url": string|null,      // the page that best confirms the match
 "note": string|null}             // one short sentence on how the match was confirmed
"exact" means a page shows the same style code (or the same barcode). "likely" means same brand and a closely matching description but no code match.`,
    maxOutputTokens: 700,
    temperature: 0,
    maxRetries: 0,
  });

  const sources: SourceLink[] = [];
  const seen = new Set<string>();
  for (const s of result.sources ?? []) {
    if (s.sourceType === "url" && s.url && !seen.has(s.url)) {
      seen.add(s.url);
      sources.push({ title: s.title || new URL(s.url).hostname.replace(/^www\./, ""), url: s.url });
    }
  }

  const j = firstJson(result.text);
  if (!j) return { match: "none", productName: null, styleCode: null, colorway: null, release: null, releaseYear: null, originalPrice: null, productUrl: null, note: null, sources };

  let match = (["exact", "likely", "none"].includes(j.match as string) ? j.match : "none") as ProductMatch["match"];
  // Without any real search results we can't trust the answer.
  if (!sources.length) match = "none";

  let productUrl = str(j.product_url);
  if (productUrl && !sources.some((s) => s.url === productUrl)) {
    // Only keep a link the search actually returned.
    productUrl = sources[0]?.url ?? null;
  }
  const releaseYear = typeof j.release_year === "number" && j.release_year > 1850 && j.release_year <= new Date().getFullYear() + 1 ? j.release_year : null;

  if (match === "none") {
    return { match, productName: null, styleCode: null, colorway: null, release: null, releaseYear: null, originalPrice: null, productUrl: null, note: str(j.note), sources };
  }
  return {
    match,
    productName: str(j.product_name),
    styleCode: str(j.style_code),
    colorway: str(j.colorway),
    release: str(j.release),
    releaseYear,
    originalPrice: str(j.original_price),
    productUrl,
    note: str(j.note),
    sources: sources.slice(0, 6),
  };
}

function urlSources(result: { sources?: { sourceType: string; url?: string; title?: string }[] }): SourceLink[] {
  const out: SourceLink[] = [];
  const seen = new Set<string>();
  for (const s of result.sources ?? []) {
    if (s.sourceType === "url" && s.url && !seen.has(s.url)) {
      seen.add(s.url);
      out.push({ title: s.title || new URL(s.url).hostname.replace(/^www\./, ""), url: s.url });
    }
  }
  return out;
}

/**
 * Brand facts from the web, used only when the brand isn't on Wikidata (common for newer
 * Indian labels). Accepted only with real search results, and only if a page confirms a
 * clothing brand with this exact name.
 */
export async function findBrandOnWeb(x: Extraction): Promise<BrandFacts | null> {
  const brand = x.brand?.value;
  if (!brand) return null;
  const { model, tools } = searchModel();
  const result = await generateText({
    model,
    tools,
    system:
      "You look up clothing brands with web search. Use only facts stated on pages you found. If no page confirms a clothing brand with exactly this name, say found:false. Reply with one JSON object and nothing else.",
    prompt: `Clothing brand printed on a tag: "${brand}"${x.india?.marketed_by ? `\nThe tag says marketed by: ${x.india.marketed_by}` : ""}${x.made_in ? `\nMade in: ${x.made_in.value}` : ""}

Return JSON:
{"found": boolean,
 "brand_name": string|null,
 "home_country": string|null,     // country the brand is based in
 "founded_year": number|null,
 "headquarters": string|null,
 "parent_company": string|null,
 "website": string|null,
 "description": string|null}       // e.g. "Indian streetwear brand"`,
    maxOutputTokens: 500,
    temperature: 0,
    maxRetries: 0,
  });
  const sources = urlSources(result);
  const j = firstJson(result.text);
  if (!j || j.found !== true || !sources.length) return null;
  const year = typeof j.founded_year === "number" && j.founded_year > 1700 && j.founded_year <= new Date().getFullYear() ? j.founded_year : null;
  return {
    source: "web",
    qid: "",
    label: str(j.brand_name) ?? brand,
    description: str(j.description),
    wikidataUrl: sources[0].url,
    countryOfOrigin: null,
    country: str(j.home_country),
    headquarters: str(j.headquarters),
    inceptionYear: year,
    parent: str(j.parent_company),
    ownedBy: null,
    founders: [],
    website: str(j.website),
    fromParent: null,
    webSources: sources.slice(0, 4),
  };
}
