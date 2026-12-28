import type { Extraction } from "./extract";
import type { DatingRuleHit, EraEstimate } from "./types";

// Step 4: estimate when the item was made, using documented tag-history rules.
// Each rule gives an earliest and/or latest year plus the reason, so the estimate
// can always be explained. High/medium rules are intersected; low ones are hints.

const NOW = new Date().getFullYear();

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

/** Parse "MFD: 08/2024", "Mfg. Aug 2024", "Month & Year of Mfg: 07-23" style strings. */
export function parseMonthYear(raw: string): { month?: number; year: number } | null {
  const s = raw.toLowerCase();
  const named = /(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*[\s.,/-]*('?\d{2,4})/.exec(s);
  if (named) {
    const y = normYear(named[2].replace("'", ""));
    if (y) return { month: MONTHS[named[1]], year: y };
  }
  const numeric = /\b(0?[1-9]|1[0-2])\s*[/.-]\s*((?:19|20)?\d{2})\b/.exec(s);
  if (numeric) {
    const y = normYear(numeric[2]);
    if (y) return { month: Number(numeric[1]), year: y };
  }
  const yearOnly = /\b(19[5-9]\d|20[0-4]\d)\b/.exec(s);
  if (yearOnly) return { year: Number(yearOnly[1]) };
  return null;
}

function normYear(y: string): number | null {
  let n = Number(y);
  if (Number.isNaN(n)) return null;
  if (y.length === 2) n += n > (NOW % 100) + 1 ? 1900 : 2000;
  return n >= 1900 && n <= NOW + 1 ? n : null;
}

function isUSMarket(x: Extraction): boolean {
  const madeUSA = /\b(u\.?s\.?a\.?|united states)\b/i.test(x.made_in?.value ?? "");
  const addrUS = x.address ? x.address.us_zip !== "not_us" || /\b(u\.?s\.?a\.?|united states)\b/i.test(x.address.country ?? "") : false;
  return Boolean(x.rn_number || x.wpl_number || madeUSA || addrUS);
}

const GONE_COUNTRIES: { re: RegExp; from?: number; to: number; name: string; confidence: DatingRuleHit["confidence"] }[] = [
  { re: /west\s*germany|w\.?\s*germany|federal republic of germany/i, to: 1991, name: "West Germany", confidence: "high" },
  { re: /\bu\.?s\.?s\.?r\.?\b|soviet union/i, to: 1991, name: "the USSR", confidence: "high" },
  { re: /czechoslovakia/i, to: 1993, name: "Czechoslovakia", confidence: "high" },
  { re: /yugoslavia/i, to: 2003, name: "Yugoslavia", confidence: "medium" },
  { re: /\bzaire\b/i, from: 1971, to: 1997, name: "Zaire", confidence: "high" },
  { re: /east\s*germany|\bg\.?d\.?r\.?\b|german democratic republic/i, to: 1991, name: "East Germany", confidence: "high" },
];

export function estimateEra(x: Extraction, opts: { releaseYear?: number | null } = {}): EraEstimate {
  const hits: DatingRuleHit[] = [];
  const us = isUSMarket(x);

  // Printed manufacture date (Indian MRP tags, some packaged items): the strongest evidence.
  if (x.india?.mfd_or_packed) {
    const d = parseMonthYear(x.india.mfd_or_packed);
    if (d) {
      const exact = d.month ? `${String(d.month).padStart(2, "0")}/${d.year}` : String(d.year);
      hits.push({ id: "printed_date", from: d.year, to: d.year, confidence: "high", reason: `The tag prints a manufacture/packing date: “${x.india.mfd_or_packed}”.` });
      return finalize(hits, exact);
    }
  }

  if (x.india?.mentions_gst) {
    hits.push({ id: "gst", from: 2017, confidence: "high", reason: "The price tag mentions GST, which India introduced in July 2017." });
  }

  for (const c of GONE_COUNTRIES) {
    if (x.made_in && c.re.test(x.made_in.value + " " + x.made_in.quote)) {
      hits.push({ id: `country_${c.name}`, from: c.from, to: c.to, confidence: c.confidence, reason: `“Made in ${c.name}” — that country name stopped being used around ${c.to}.` });
    }
  }

  if (x.union_label_text) {
    const u = x.union_label_text.toUpperCase();
    if (/UNITE\s*HERE/.test(u)) hits.push({ id: "union_unitehere", from: 2004, confidence: "medium", reason: "UNITE HERE union label: that union was formed in 2004." });
    else if (/\bUNITE\b/.test(u)) hits.push({ id: "union_unite", from: 1995, to: 2004, confidence: "medium", reason: "UNITE union label: used between the 1995 merger and the 2004 merger." });
    else if (/ACTWU|AMALGAMATED CLOTHING (AND|&) TEXTILE/.test(u)) hits.push({ id: "union_actwu", from: 1976, to: 1995, confidence: "medium", reason: "ACTWU union label: that union existed from 1976 to 1995." });
    else if (/ILGWU|LADIES.? GARMENT/.test(u)) hits.push({ id: "union_ilgwu", to: 1995, confidence: "medium", reason: "ILGWU union label: the ILGWU merged into UNITE in 1995. Its label design narrows this further (see Cornell's ILGWU label timeline)." });
  }

  if (x.address && x.address.us_zip !== "not_us") {
    if (x.address.us_zip === "none") hits.push({ id: "no_zip", to: 1963, confidence: "medium", reason: "US address printed without a ZIP code. ZIP codes arrived in 1963." });
    if (x.address.us_zip === "5-digit") hits.push({ id: "zip5", from: 1963, confidence: "medium", reason: "US address with a ZIP code, so 1963 or later." });
    if (x.address.us_zip === "zip+4") hits.push({ id: "zip4", from: 1983, confidence: "medium", reason: "US address with a ZIP+4 code, introduced in 1983." });
  }

  if (us && x.care) {
    if (x.care.has_symbols && !x.care.has_words) hits.push({ id: "care_symbols_only", from: 1999, confidence: "medium", reason: "Care symbols with no words on a US-market tag. The FTC allowed symbols from July 1997 and words stopped being required beside them at the end of 1998." });
    else if (x.care.has_symbols) hits.push({ id: "care_symbols", from: 1997, confidence: "medium", reason: "Care symbols on a US-market tag. The FTC allowed symbols in place of words from July 1997." });
    else hits.push({ id: "care_words", from: 1971, confidence: "low", reason: "Written care instructions on a US-market tag. Permanent care labels became required in the early 1970s." });
  }
  if (us && !x.care && x.tag_status === "intact") {
    hits.push({ id: "no_care", to: 1972, confidence: "low", reason: "An intact US-market tag with no care instructions often means before the early-1970s care-label rule." });
  }

  if (us && x.fibres.length) hits.push({ id: "fibre_label", from: 1960, confidence: "low", reason: "Fibre content on a US-market tag. The US fibre-labelling law took effect in 1960." });
  if (x.website_on_tag) hits.push({ id: "website", from: 1994, confidence: "low", reason: `A web/email address is printed on the tag (${x.website_on_tag}), which points to the mid-1990s or later.` });
  if (x.qr_code_present) hits.push({ id: "qr", from: 2010, confidence: "low", reason: "A QR code on the tag. These became common on clothing in the 2010s." });
  if (x.barcode_digits) hits.push({ id: "barcode", from: 1974, confidence: "low", reason: "A retail barcode is printed. UPC barcodes were first scanned in shops in 1974." });

  if (opts.releaseYear) hits.push({ id: "release", from: opts.releaseYear, confidence: "medium", reason: `A product page puts this item's release in ${opts.releaseYear}.` });

  return finalize(hits);
}

function finalize(hits: DatingRuleHit[], exact?: string): EraEstimate {
  if (exact) return { label: exact, exact, from: hits[0]?.from, to: hits[0]?.to, confidence: "high", hits, conflict: false };

  const strong = hits.filter((h) => h.confidence !== "low");
  const pool = strong.length ? strong : hits;
  if (!pool.length) return { label: null, confidence: "low", hits, conflict: false };

  const froms = pool.map((h) => h.from).filter((v): v is number => v !== undefined);
  const tos = pool.map((h) => h.to).filter((v): v is number => v !== undefined);
  const from = froms.length ? Math.max(...froms) : undefined;
  const to = tos.length ? Math.min(...tos) : undefined;
  const conflict = from !== undefined && to !== undefined && from > to;
  const confidence: EraEstimate["confidence"] = strong.some((h) => h.confidence === "high") ? "high" : strong.length ? "medium" : "low";

  if (conflict) {
    return { label: "Clues disagree", from, to, confidence: "low", hits, conflict: true };
  }
  let label: string;
  if (from !== undefined && to !== undefined) label = from === to ? `${from}` : `${from}–${to}`;
  else if (from !== undefined) label = from >= NOW - 1 ? `${from} or later (recent)` : `${from} or later`;
  else label = `Before ${to}`;
  return { label, from, to, confidence, hits, conflict: false };
}
