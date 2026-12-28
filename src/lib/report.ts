import type { Extraction } from "./extract";
import type { BrandFacts } from "./wikidata";
import type { ProductMatch } from "./product";
import type { AuthCheck, EraEstimate, Field, HighlightCard, Report, ReportSection, Verdict } from "./types";

// Final step: put every value in a field with its source. The summary is built from
// these fields with a template — no model writes it, so it can't add facts.

const nf = (label: string): Field => ({ label, value: null, source: "none" });
const opt = (f: Field): Field => ({ ...f, optional: true });

function tagField(label: string, q: { value: string; quote: string; photo: number } | null | undefined): Field {
  return q ? { label, value: q.value, source: "tag", evidence: `“${q.quote}” (photo ${q.photo})` } : nf(label);
}

function plainTag(label: string, v: string | null | undefined, evidence?: string): Field {
  return v ? { label, value: v, source: "tag", evidence } : nf(label);
}

export function buildReport(args: {
  x: Extraction;
  brand: BrandFacts | null;
  product: ProductMatch | null;
  era: EraEstimate;
  checks: AuthCheck[];
  verdict: Verdict;
  verdictReason: string;
  warnings: string[];
}): Report {
  const { x, brand, product, era, checks, verdict, verdictReason, warnings } = args;
  const fromWeb = brand?.source === "web";
  const wdLink = brand ? (fromWeb ? brand.webSources : [{ title: `Wikidata: ${brand.label}`, url: brand.wikidataUrl }]) : undefined;
  const brandSource: Field["source"] = fromWeb ? "web" : "wikidata";
  const wd = (label: string, v: string | number | null | undefined, prop: string, key?: string): Field => {
    if (!brand || v === null || v === undefined || v === "") return nf(label);
    if (fromWeb) return { label, value: String(v), source: "web", evidence: "Not on Wikidata; found on the web pages linked", links: wdLink };
    const viaParent = key && brand.fromParent?.fields.includes(key);
    return viaParent
      ? { label, value: String(v), source: "wikidata", evidence: `Wikidata property ${prop}, taken from the parent company ${brand.fromParent!.label}`, links: [{ title: `Wikidata: ${brand.fromParent!.label}`, url: brand.fromParent!.url }] }
      : { label, value: String(v), source: "wikidata", evidence: `Wikidata property ${prop}`, links: wdLink };
  };
  const webLinks = product?.productUrl ? [{ title: "Product page", url: product.productUrl }, ...product.sources.filter((s) => s.url !== product.productUrl).slice(0, 2)] : product?.sources.slice(0, 3);
  const web = (label: string, v: string | null | undefined): Field =>
    product && product.match !== "none" && v ? { label, value: v, source: "web", evidence: product.match === "exact" ? "Matched by style code / barcode" : "Likely match by description — verify", links: webLinks, confidence: product.match === "exact" ? "high" : "low" } : nf(label);

  const homeCountry = brand?.countryOfOrigin ?? brand?.country ?? null;

  const identity: ReportSection = {
    id: "identity",
    title: "What it is",
    fields: [
      tagField("Brand", x.brand),
      opt(tagField("Line / sub-brand", x.line_or_subbrand)),
      !product && x.brand && !x.style_code && !x.barcode_digits
        ? { ...nf("Exact product"), evidence: "Not searched: the tags show no style code or barcode to match exactly." }
        : web("Exact product", product?.productName),
      tagField("Style / article code", x.style_code),
      opt(web("Colourway", product?.colorway)),
      x.garment_type ? { label: "Item type", value: x.garment_type, source: "seen" } : nf("Item type"),
      x.colors.length ? { label: "Colours", value: x.colors.join(", "), source: "seen" } : nf("Colours"),
      opt(plainTag("Barcode", x.barcode_digits)),
    ],
  };

  const brandSec: ReportSection = {
    id: "brand",
    title: "About the brand",
    fields: [
      brand
        ? { label: "Matched brand", value: brand.description ? `${brand.label} — ${brand.description}` : brand.label, source: brandSource, links: wdLink }
        : { ...nf("Matched brand"), evidence: x.brand ? `“${x.brand.value}” isn't on Wikidata${x.india?.marketed_by ? `. The tag names the company: ${x.india.marketed_by}` : ""}. Facts are left blank rather than guessed.` : undefined },
      wd("Brand's home country", homeCountry, brand?.countryOfOrigin ? "P495 (country of origin)" : "P17 (country)", brand?.countryOfOrigin ? "countryOfOrigin" : "country"),
      opt(wd("Headquarters", brand?.headquarters, "P159", "headquarters")),
      wd("Founded", brand?.inceptionYear, "P571", "inceptionYear"),
      opt(wd("Founders", brand?.founders.join(", "), "P112", "founders")),
      wd("Parent company", brand?.parent ?? brand?.ownedBy, brand?.parent ? "P749" : "P127"),
      brand?.website ? { label: "Official website", value: brand.website, source: brandSource, links: [{ title: "Official website", url: brand.website }] } : opt(nf("Official website")),
    ],
  };

  const making: ReportSection = {
    id: "making",
    title: "Where it was made",
    fields: [
      tagField("Made in", x.made_in),
      opt(plainTag("Manufactured by", x.india?.manufactured_by)),
      opt(plainTag("Marketed by", x.india?.marketed_by)),
      opt(plainTag("Imported by", x.india?.imported_by)),
      x.address ? { label: "Address on tag", value: x.address.text, source: "tag" } : opt(nf("Address on tag")),
      x.rn_number ? { label: "RN number", value: `RN ${x.rn_number}`, source: "tag", evidence: "US registration number. Search it to see the company that holds it.", links: [{ title: "FTC RN database", url: "https://rn.ftc.gov/Account/BasicSearch" }] } : opt(nf("RN number")),
      opt(plainTag("CA number", x.ca_number ? `CA ${x.ca_number}` : null, "Canadian registration number")),
      opt(plainTag("WPL number", x.wpl_number ? `WPL ${x.wpl_number}` : null)),
    ],
  };

  const fibreText = x.fibres.length
    ? x.fibres.map((f) => `${f.percent !== null ? `${f.percent}% ` : ""}${f.fibre}${f.part ? ` (${f.part})` : ""}`).join(", ")
    : null;
  const material: ReportSection = {
    id: "material",
    title: "Material, size and care",
    fields: [
      plainTag("Fibre content", fibreText),
      x.size ? { label: "Size", value: `${x.size.value}${x.size.system !== "unknown" && x.size.system !== "other" ? ` (${x.size.system.replace("_", " ")})` : ""}`, source: "tag", evidence: `“${x.size.quote}”` } : nf("Size"),
      x.care && x.care.instructions.length ? { label: "Care", value: x.care.instructions.join("; "), source: "tag", evidence: x.care.has_symbols ? (x.care.has_words ? "Symbols and words" : "Decoded from care symbols") : "Written instructions" } : nf("Care"),
    ],
  };

  const age: ReportSection = {
    id: "age",
    title: "How old it is",
    fields: [
      era.label
        ? { label: era.exact ? "Manufacture date" : "Estimated era", value: era.label, source: era.exact ? "tag" : "rule", confidence: era.confidence, evidence: era.hits.map((h) => h.reason).join(" ") }
        : { label: "Estimated era", value: null, source: "none", evidence: "No dating clues on the tags." },
      opt(web("Release", product?.release)),
    ],
  };

  const pe = cleanEstimate(x.price_estimate);
  const price: ReportSection = {
    id: "price",
    title: "Price",
    fields: [
      opt(plainTag("MRP on tag", x.india?.mrp)),
      opt(web("Listed price", product?.originalPrice)),
      pe?.newRange
        ? { label: "New price", value: pe.newRange, source: "estimate", evidence: pe.basis, confidence: x.india?.mrp ? "medium" : "low" }
        : { ...nf("New price"), evidence: "The AI didn't know this brand's prices, so no estimate is shown." },
      pe?.usedRange
        ? { label: "Second-hand value", value: pe.usedRange, source: "estimate", evidence: "A fair thrift or resale price for this condition. Check recent listings before you pay.", confidence: "low" }
        : opt(nf("Second-hand value")),
    ],
  };

  const condition: ReportSection = {
    id: "condition",
    title: "Condition",
    fields: x.condition_notes.length
      ? x.condition_notes.map((n, i) => ({ label: i === 0 ? "Visible wear" : "", value: n, source: "seen" as const }))
      : [{ label: "Visible wear", value: "None visible in these photos", source: "seen" as const }],
  };

  const sections = [identity, brandSec, making, material, age, price, condition];

  const verdictLabel: Record<Verdict, string> = { consistent: "Consistent", red_flags: "Red flags", cant_tell: "Can't tell" };

  const highlights: HighlightCard[] = [
    { key: "brand", label: "Brand", value: x.brand?.value ?? "Not found", source: x.brand ? "tag" : "none", note: brand ? brand.label : undefined },
    { key: "home", label: "Brand from", value: homeCountry ?? "Not found", source: homeCountry ? brandSource : "none", note: homeCountry ? undefined : x.brand ? "This brand isn't on Wikidata, so its home country is left blank rather than guessed." : undefined },
    { key: "made", label: "Made in", value: x.made_in?.value ?? "Not found", source: x.made_in ? "tag" : "none" },
    { key: "era", label: era.exact ? "Made" : "Era", value: era.label ?? "Not found", source: era.label ? (era.exact ? "tag" : "rule") : "none" },
    { key: "material", label: "Material", value: x.fibres.length ? x.fibres.slice(0, 2).map((f) => `${f.percent !== null ? `${f.percent}% ` : ""}${f.fibre}`).join(", ") : "Not found", source: x.fibres.length ? "tag" : "none" },
    { key: "product", label: "Product", value: product && product.match !== "none" && product.productName ? product.productName : "Not found", source: product && product.match !== "none" && product.productName ? "web" : "none" },
    x.india?.mrp
      ? { key: "price", label: "Price", value: x.india.mrp, source: "tag", note: "MRP printed on the tag." }
      : pe?.newHigh
        ? { key: "price", label: "Price", value: `Up to ${pe.newHigh} new`, source: "estimate", note: `AI estimate: ${pe.newRange} new${pe.usedRange ? `, ${pe.usedRange} second-hand` : ""}. Not a live price.` }
        : { key: "price", label: "Price", value: "Not found", source: "none" },
    { key: "verdict", label: "Authenticity", value: verdictLabel[verdict], source: "rule", note: verdictReason },
  ];

  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    summary: buildSummary(x, brand, product, era, verdict),
    verdict,
    verdictReason,
    highlights,
    sections,
    checks,
    era,
    photos: x.photos.map((p) => ({ index: p.photo, kind: p.kind, readable: p.readable, transcription: p.transcription })),
    warnings,
  };
}

function money(n: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${Math.round(n).toLocaleString("en-IN")}`;
  }
}

/** Validate the model's price estimate and format it. Drops anything implausible. */
export function cleanEstimate(e: Extraction["price_estimate"]) {
  if (!e) return null;
  const cur = /^[A-Z]{3}$/.test(e.currency ?? "") ? e.currency : "INR";
  const ok = (lo: number | null, hi: number | null) => lo !== null && hi !== null && lo > 0 && hi >= lo && hi < 10_000_000;
  const range = (lo: number, hi: number) => (lo === hi ? money(lo, cur) : `${money(lo, cur)}–${money(hi, cur)}`);
  const newOk = ok(e.new_low, e.new_high);
  const usedOk = ok(e.secondhand_low, e.secondhand_high);
  if (!newOk && !usedOk) return null;
  return {
    newRange: newOk ? range(e.new_low!, e.new_high!) : null,
    newHigh: newOk ? money(e.new_high!, cur) : null,
    usedRange: usedOk ? range(e.secondhand_low!, e.secondhand_high!) : null,
    basis: e.basis,
  };
}

const NEEDS_THE = /^(united states|united kingdom|netherlands|philippines|czech republic|united arab emirates|dominican republic|maldives)$/i;
const place = (c: string) => (NEEDS_THE.test(c.trim()) ? `the ${c.trim()}` : c.trim());

function buildSummary(x: Extraction, brand: BrandFacts | null, product: ProductMatch | null, era: EraEstimate, verdict: Verdict): string {
  if (!x.brand) {
    return x.tag_status === "missing_or_unreadable"
      ? "No readable tags in these photos. Take a close, sharp photo of the brand label and the care tag."
      : "No brand label could be read. The rest of the report shows what the tags do say.";
  }
  const parts: string[] = [];
  const what = product && product.match === "exact" && product.productName ? product.productName : `${x.brand.value}${x.garment_type ? ` ${x.garment_type}` : ""}`;
  parts.push(`${what}.`);
  const home = brand?.countryOfOrigin ?? brand?.country;
  if (home && x.made_in) parts.push(`The brand is from ${place(home)}; this piece was made in ${place(x.made_in.value)}.`);
  else if (home) parts.push(`The brand is from ${place(home)}.`);
  else if (x.made_in) parts.push(`Made in ${place(x.made_in.value)}.`);
  if (era.exact) parts.push(`Tag date: ${era.exact}.`);
  else if (era.label && !era.conflict) parts.push(`Tag clues date it to ${era.label.replace(/^Before/, "before")}.`);
  const pe = cleanEstimate(x.price_estimate);
  if (x.india?.mrp) parts.push(`The tag's MRP is ${x.india.mrp}.`);
  else if (pe?.newRange) parts.push(`New, it usually costs about ${pe.newRange} (AI estimate).`);
  const v = { consistent: "The checks that could run are consistent with a genuine item.", red_flags: "Some checks raised red flags — read them below.", cant_tell: "There isn't enough evidence to judge authenticity." }[verdict];
  parts.push(v);
  return parts.join(" ");
}
