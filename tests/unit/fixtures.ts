import { MockLanguageModelV4 } from "ai/test";
import type { Extraction } from "@/lib/extract";
import type { BrandFacts } from "@/lib/wikidata";
import type { ProductMatch } from "@/lib/product";

/** A blank, readable extraction. Override only what a test needs. */
export function extraction(over: Partial<Extraction> = {}): Extraction {
  return {
    photos: [{ photo: 1, kind: "brand_label", readable: true, transcription: "" }],
    tag_status: "intact",
    brand: null,
    line_or_subbrand: null,
    logo_on_garment: null,
    garment_type: null,
    colors: [],
    made_in: null,
    fibres: [],
    size: null,
    rn_number: null,
    ca_number: null,
    wpl_number: null,
    style_code: null,
    barcode_digits: null,
    care: null,
    union_label_text: null,
    address: null,
    website_on_tag: null,
    qr_code_present: false,
    india: null,
    condition_notes: [],
    price_estimate: null,
    red_flag_observations: [],
    ...over,
  };
}

export const q = (value: string, quote = value.toUpperCase(), photo = 1) => ({ value, quote, photo });

export function brandFacts(over: Partial<BrandFacts> = {}): BrandFacts {
  return {
    source: "wikidata",
    qid: "Q1",
    label: "Test Brand",
    description: "clothing brand",
    wikidataUrl: "https://www.wikidata.org/wiki/Q1",
    countryOfOrigin: null,
    country: "United States",
    headquarters: "San Francisco",
    inceptionYear: 1900,
    parent: null,
    ownedBy: null,
    founders: [],
    website: null,
    fromParent: null,
    ...over,
  };
}

export function product(over: Partial<ProductMatch> = {}): ProductMatch {
  return {
    match: "exact",
    productName: "Test Runner",
    styleCode: "CW2288-111",
    colorway: "White/White",
    release: "Spring 2020",
    releaseYear: 2020,
    originalPrice: "$100",
    productUrl: "https://shop.example.com/p/1",
    note: "The listing shows the same style code.",
    sources: [{ title: "shop.example.com", url: "https://shop.example.com/p/1" }],
    ...over,
  };
}

/** A mock model that answers with fixed text and optional URL sources. */
export function textModel(text: string, sources: { url: string; title?: string }[] = []) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [
        ...sources.map((s, i) => ({ type: "source" as const, sourceType: "url" as const, id: `s${i}`, url: s.url, title: s.title })),
        { type: "text" as const, text },
      ],
      finishReason: { unified: "stop" as const, raw: undefined },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 20, text: 20, reasoning: undefined },
      },
      warnings: [],
    }),
  });
}
