import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StreamEvent } from "@/lib/types";
import { brandFacts, extraction, product, q } from "./fixtures";

const m = vi.hoisted(() => ({
  extract: vi.fn(),
  brand: vi.fn(),
  product: vi.fn(),
  webBrand: vi.fn(),
  search: { on: true },
  noted: vi.fn(),
}));
vi.mock("@/lib/extract", () => ({ extractFromPhotos: m.extract }));
vi.mock("@/lib/wikidata", () => ({ lookupBrand: m.brand }));
vi.mock("@/lib/product", () => ({ findProduct: m.product, findBrandOnWeb: m.webBrand }));
vi.mock("@/lib/models", () => ({ searchAvailable: () => m.search.on, noteSearchError: m.noted }));

import { runPipeline } from "@/lib/pipeline";

async function run() {
  const events: StreamEvent[] = [];
  await runPipeline([{ dataUrl: "data:image/png;base64,AA==" }], (e) => events.push(e));
  return events;
}

describe("runPipeline", () => {
  beforeEach(() => {
    m.extract.mockReset();
    m.brand.mockReset();
    m.product.mockReset();
    m.webBrand.mockReset();
    m.noted.mockReset();
    m.search.on = true;
    m.product.mockResolvedValue(null);
    m.webBrand.mockResolvedValue(null);
    m.brand.mockResolvedValue(null);
  });

  it("doesn't search the web when search is off, and says so", async () => {
    m.search.on = false;
    m.extract.mockResolvedValue(extraction({ brand: q("Bonkers Corner"), style_code: q("BC-123") }));
    m.brand.mockResolvedValue(null);
    const events = await run();
    expect(m.product).not.toHaveBeenCalled();
    expect(m.webBrand).not.toHaveBeenCalled();
    const last = events.at(-1)!;
    if (last.type !== "report") throw new Error("no report");
    expect(last.report.warnings.join(" ")).toMatch(/Web search is off/);
  });

  it("looks the brand up on the web only when Wikidata doesn't have it", async () => {
    m.extract.mockResolvedValue(extraction({ brand: q("Bonkers Corner") }));
    m.brand.mockResolvedValue(null);
    m.webBrand.mockResolvedValue(brandFacts({ source: "web", label: "Bonkers Corner", country: "India" }));
    const events = await run();
    expect(m.webBrand).toHaveBeenCalledTimes(1);
    const last = events.at(-1)!;
    if (last.type !== "report") throw new Error("no report");
    expect(last.report.highlights.find((h) => h.key === "home")).toMatchObject({ value: "India", source: "web" });

    m.webBrand.mockClear();
    m.brand.mockResolvedValue(brandFacts());
    await run();
    expect(m.webBrand).not.toHaveBeenCalled();
  });

  it("reports every step in order and ends with the report", async () => {
    m.extract.mockResolvedValue(extraction({ brand: q("Nike"), style_code: q("CW2288-111"), logo_on_garment: "Nike" }));
    m.brand.mockResolvedValue(brandFacts({ label: "Nike" }));
    m.product.mockResolvedValue(product());
    const events = await run();
    expect(events.filter((e) => e.type === "step").map((e) => (e as { step: string }).step)).toEqual(["extract", "brand", "product", "dating", "checks", "done"]);
    const last = events.at(-1)!;
    expect(last.type).toBe("report");
    if (last.type === "report") {
      expect(last.report.verdict).toBe("consistent");
      expect(last.report.era.label).toBe("2020 or later");
    }
  });

  it("skips lookups when no brand was read", async () => {
    m.extract.mockResolvedValue(extraction({ tag_status: "missing_or_unreadable" }));
    const events = await run();
    expect(m.brand).not.toHaveBeenCalled();
    expect(m.product).not.toHaveBeenCalled();
    expect(events.at(-1)?.type).toBe("report");
  });

  it("keeps going when a lookup fails, and says so", async () => {
    m.extract.mockResolvedValue(extraction({ brand: q("Zara") }));
    m.brand.mockRejectedValue(new Error("Wikidata returned 503"));
    m.product.mockRejectedValue(new Error("timeout"));
    m.webBrand.mockResolvedValue(null);
    const events = await run();
    const last = events.at(-1)!;
    expect(last.type).toBe("report");
    if (last.type === "report") expect(last.report.warnings).toHaveLength(2);
  });

  it("explains a product search that's over its quota", async () => {
    m.extract.mockResolvedValue(extraction({ brand: q("Nike"), style_code: q("CW2288-111") }));
    m.brand.mockResolvedValue(null);
    m.product.mockRejectedValue(new Error("You exceeded your current quota"));
    const events = await run();
    const last = events.at(-1)!;
    if (last.type !== "report") throw new Error("no report");
    expect(last.report.warnings.join(" ")).toMatch(/over its limit/);
    expect(m.noted).toHaveBeenCalled();
  });

  it.each([
    ["To use free AI Gateway credit, add a credit card in the Vercel dashboard", /add a card in Vercel|GOOGLE_GENERATIVE_AI_API_KEY/],
    ["OIDC token not found", /isn't connected to AI Gateway/],
    ["Insufficient funds: 402", /out of credits/],
    ["You exceeded your current quota, please check your plan", /free daily limit is used up/],
    ["Something odd", /The tag reader failed: Something odd/],
  ])("turns AI error %j into a plain message", async (msg, expected) => {
    m.extract.mockRejectedValue(new Error(msg));
    const events = await run();
    expect(events).toHaveLength(2);
    const err = events[1];
    expect(err.type).toBe("error");
    if (err.type === "error") expect(err.message).toMatch(expected);
  });
});
