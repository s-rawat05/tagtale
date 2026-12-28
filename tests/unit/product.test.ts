import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LanguageModel } from "ai";
import { extraction, q, textModel } from "./fixtures";

const state = vi.hoisted(() => ({ model: null as unknown }));
vi.mock("@/lib/models", () => ({
  searchModel: () => ({ model: state.model as LanguageModel }),
  visionModel: () => state.model as LanguageModel,
  provider: "test",
}));

import { findBrandOnWeb, findProduct } from "@/lib/product";

const nike = extraction({ brand: q("Nike"), style_code: q("CW2288-111"), garment_type: "sneaker" });
const json = (o: object) => `Here you go:\n${JSON.stringify(o)}\n[1]`;

describe("findProduct", () => {
  beforeEach(() => {
    state.model = null;
  });

  it("does nothing without a brand", async () => {
    expect(await findProduct(extraction())).toBeNull();
  });

  it("doesn't spend a search when there's no style code or barcode", async () => {
    const model = textModel("{}");
    state.model = model;
    expect(await findProduct(extraction({ brand: q("Zara"), garment_type: "shirt" }))).toBeNull();
    expect((model as unknown as { doGenerateCalls: unknown[] }).doGenerateCalls).toHaveLength(0);
  });

  it("accepts an exact match and keeps a link the search returned", async () => {
    state.model = textModel(
      json({ match: "exact", product_name: "Air Force 1 '07", style_code: "CW2288-111", colorway: "White/White", release: "2019", release_year: 2019, original_price: "$110", product_url: "https://shop.example.com/af1", note: "Same style code." }),
      [{ url: "https://shop.example.com/af1", title: "Shop" }, { url: "https://other.example.com/x" }],
    );
    const p = await findProduct(nike);
    expect(p).toMatchObject({ match: "exact", productName: "Air Force 1 '07", releaseYear: 2019, productUrl: "https://shop.example.com/af1" });
    expect(p?.sources).toHaveLength(2);
  });

  it("replaces a link the search didn't return with a real source", async () => {
    state.model = textModel(json({ match: "exact", product_name: "X", product_url: "https://made-up.example.com/" }), [{ url: "https://real.example.com/p" }]);
    expect((await findProduct(nike))?.productUrl).toBe("https://real.example.com/p");
  });

  it("refuses a match when the search returned no sources", async () => {
    state.model = textModel(json({ match: "exact", product_name: "X" }));
    const p = await findProduct(nike);
    expect(p?.match).toBe("none");
    expect(p?.productName).toBeNull();
  });

  it("handles a reply that isn't JSON", async () => {
    state.model = textModel("I couldn't find it.", [{ url: "https://a.example.com" }]);
    expect((await findProduct(nike))?.match).toBe("none");
  });

  it("drops impossible release years and string 'null' values", async () => {
    state.model = textModel(json({ match: "likely", product_name: "Tee", release_year: 3020, colorway: "null" }), [{ url: "https://a.example.com" }]);
    const p = await findProduct(nike);
    expect(p).toMatchObject({ match: "likely", releaseYear: null, colorway: null });
  });
});

describe("findBrandOnWeb", () => {
  const bc = extraction({ brand: q("Bonkers Corner") });

  it("returns sourced facts for a brand a page confirms", async () => {
    state.model = textModel(JSON.stringify({ found: true, brand_name: "Bonkers Corner", home_country: "India", founded_year: 2015, headquarters: "Mumbai", description: "Indian streetwear brand" }), [{ url: "https://news.example.com/bonkers-corner" }]);
    const b = await findBrandOnWeb(bc);
    expect(b).toMatchObject({ source: "web", label: "Bonkers Corner", country: "India", inceptionYear: 2015 });
    expect(b?.webSources?.[0].url).toBe("https://news.example.com/bonkers-corner");
  });

  it("rejects answers without search results or without confirmation", async () => {
    state.model = textModel(JSON.stringify({ found: true, home_country: "India" }));
    expect(await findBrandOnWeb(bc)).toBeNull();
    state.model = textModel(JSON.stringify({ found: false }), [{ url: "https://a.example.com" }]);
    expect(await findBrandOnWeb(bc)).toBeNull();
  });
});
