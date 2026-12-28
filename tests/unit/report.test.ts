import { describe, expect, it } from "vitest";
import { buildReport } from "@/lib/report";
import { estimateEra } from "@/lib/dating";
import { runChecks } from "@/lib/authenticity";
import type { Extraction } from "@/lib/extract";
import type { BrandFacts } from "@/lib/wikidata";
import type { ProductMatch } from "@/lib/product";
import { brandFacts, extraction, product, q } from "./fixtures";

function report(x: Extraction, brand: BrandFacts | null = null, prod: ProductMatch | null = null) {
  const era = estimateEra(x);
  const { checks, verdict, reason } = runChecks(x, prod, era);
  return buildReport({ x, brand, product: prod, era, checks, verdict, verdictReason: reason, warnings: [] });
}
const field = (r: ReturnType<typeof report>, label: string) => r.sections.flatMap((s) => s.fields).find((f) => f.label === label);

describe("buildReport", () => {
  it("tags tag-read values with the exact quote and photo", () => {
    const r = report(extraction({ brand: q("Levi's", "LEVI STRAUSS & CO.", 2), made_in: q("Bangladesh", "MADE IN BANGLADESH", 1) }));
    expect(field(r, "Brand")).toMatchObject({ value: "Levi's", source: "tag", evidence: "“LEVI STRAUSS & CO.” (photo 2)" });
    expect(field(r, "Made in")).toMatchObject({ value: "Bangladesh", source: "tag" });
  });

  it("marks missing core fields as not found and missing extras as optional", () => {
    const r = report(extraction({ brand: q("Zara") }));
    expect(field(r, "Made in")).toMatchObject({ value: null, source: "none" });
    expect(field(r, "Manufactured by")?.optional).toBe(true);
    expect(field(r, "CA number")?.optional).toBe(true);
    expect(field(r, "Made in")?.optional).toBeUndefined();
  });

  it("links Wikidata facts and says when they came from the parent company", () => {
    const b = brandFacts({ label: "Levi's", headquarters: "San Francisco", fromParent: { label: "Levi Strauss & Co.", url: "https://www.wikidata.org/wiki/Q127962", fields: ["headquarters"] } });
    const r = report(extraction({ brand: q("Levi's") }), b);
    expect(field(r, "Headquarters")?.evidence).toMatch(/parent company Levi Strauss & Co\./);
    expect(field(r, "Headquarters")?.links?.[0].url).toBe("https://www.wikidata.org/wiki/Q127962");
    expect(field(r, "Brand's home country")).toMatchObject({ value: "United States", source: "wikidata" });
  });

  it("only shows web details for a real match, with lower confidence for likely ones", () => {
    const x = extraction({ brand: q("Nike") });
    expect(field(report(x, null, product({ match: "none" })), "Exact product")?.value).toBeNull();
    expect(field(report(x, null, product({ match: "likely" })), "Exact product")?.confidence).toBe("low");
    expect(field(report(x, null, product()), "Exact product")).toMatchObject({ value: "Test Runner", source: "web", confidence: "high" });
  });

  it("says when the product wasn't searched for lack of a code", () => {
    const f = field(report(extraction({ brand: q("Zara") })), "Exact product");
    expect(f).toMatchObject({ value: null, source: "none" });
    expect(f?.evidence).toMatch(/no style code or barcode/);
  });

  it("shows price estimates as AI estimates, never as facts", () => {
    const x = extraction({
      brand: q("Bonkers Corner"),
      price_estimate: { currency: "INR", new_low: 999, new_high: 1799, secondhand_low: 300, secondhand_high: 700, basis: "Indian streetwear brand; cotton joggers." },
    });
    const r = report(x);
    expect(field(r, "New price")).toMatchObject({ value: "₹999–₹1,799", source: "estimate", confidence: "low" });
    expect(field(r, "Second-hand value")).toMatchObject({ value: "₹300–₹700", source: "estimate" });
    expect(r.highlights.find((h) => h.key === "price")).toMatchObject({ value: "Up to ₹1,799 new", source: "estimate" });
    expect(r.summary).toContain("about ₹999–₹1,799 (AI estimate)");
  });

  it("prefers the printed MRP over any estimate", () => {
    const x = extraction({
      brand: q("Allen Solly"),
      india: { mrp: "₹2,499 (Incl. of all taxes)", mfd_or_packed: null, marketed_by: null, manufactured_by: null, imported_by: null, customer_care: null, mentions_gst: false },
      price_estimate: { currency: "INR", new_low: 2000, new_high: 2600, secondhand_low: null, secondhand_high: null, basis: "MRP printed." },
    });
    const r = report(x);
    expect(r.highlights.find((h) => h.key === "price")).toMatchObject({ value: "₹2,499 (Incl. of all taxes)", source: "tag" });
    expect(field(r, "New price")?.confidence).toBe("medium");
  });

  it("drops impossible price estimates", () => {
    const r = report(extraction({ brand: q("X"), price_estimate: { currency: "INR", new_low: 5000, new_high: 100, secondhand_low: -1, secondhand_high: 10, basis: "" } }));
    expect(field(r, "New price")?.value).toBeNull();
    expect(r.highlights.find((h) => h.key === "price")?.value).toBe("Not found");
  });

  it("says when a brand isn't on Wikidata instead of guessing", () => {
    const x = extraction({
      brand: q("Bonkers Corner"),
      india: { mrp: null, mfd_or_packed: null, marketed_by: "Bonkers Corner, Mumbai", manufactured_by: null, imported_by: null, customer_care: null, mentions_gst: false },
    });
    const r = report(x, null);
    expect(field(r, "Matched brand")?.value).toBeNull();
    expect(field(r, "Matched brand")?.evidence).toMatch(/isn't on Wikidata.*Bonkers Corner, Mumbai/);
    expect(r.highlights.find((h) => h.key === "home")).toMatchObject({ value: "Not found", source: "none" });
  });

  it("labels brand facts found on the web as web, with links", () => {
    const b = brandFacts({ source: "web", label: "Bonkers Corner", country: "India", webSources: [{ title: "about", url: "https://example.com/about" }] });
    const r = report(extraction({ brand: q("Bonkers Corner") }), b);
    expect(field(r, "Brand's home country")).toMatchObject({ value: "India", source: "web" });
    expect(field(r, "Brand's home country")?.links?.[0].url).toBe("https://example.com/about");
  });

  it("builds the summary only from fields, with natural country names", () => {
    const r = report(extraction({ brand: q("Levi's"), made_in: q("United States", "MADE IN U.S.A.") }), brandFacts());
    expect(r.summary).toContain("The brand is from the United States; this piece was made in the United States.");
  });

  it("asks for better photos when no tag is readable", () => {
    const r = report(extraction({ tag_status: "missing_or_unreadable" }));
    expect(r.summary).toMatch(/No readable tags/);
    expect(r.verdict).toBe("cant_tell");
  });

  it("returns eight highlight cards ending with the verdict", () => {
    const r = report(extraction({ brand: q("Nike") }));
    expect(r.highlights).toHaveLength(8);
    expect(r.highlights.at(-1)).toMatchObject({ key: "verdict", label: "Authenticity" });
    expect(r.highlights[0]).toMatchObject({ label: "Brand", value: "Nike", source: "tag" });
  });

  it("never fills a value without a source", () => {
    const r = report(extraction({ brand: q("Nike"), fibres: [{ fibre: "cotton", percent: 100, part: null }] }), brandFacts(), product());
    for (const f of r.sections.flatMap((s) => s.fields)) {
      if (f.value) expect(f.source).not.toBe("none");
      else expect(f.source).toBe("none");
    }
  });
});
