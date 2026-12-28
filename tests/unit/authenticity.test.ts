import { describe, expect, it } from "vitest";
import { runChecks } from "@/lib/authenticity";
import { estimateEra } from "@/lib/dating";
import { extraction, product, q } from "./fixtures";

const noEra = estimateEra(extraction());

describe("runChecks", () => {
  it("can't tell without a readable brand label", () => {
    const r = runChecks(extraction({ tag_status: "missing_or_unreadable" }), null, noEra);
    expect(r.verdict).toBe("cant_tell");
    expect(r.checks[0].title).toMatch(/missing or unreadable/i);
  });

  it("raises a red flag when label and logo disagree", () => {
    const r = runChecks(extraction({ brand: q("Nike"), logo_on_garment: "Adidas" }), null, noEra);
    expect(r.verdict).toBe("red_flags");
    expect(r.checks.find((c) => c.status === "warn")?.severity).toBe("major");
  });

  it("is consistent when independent checks pass and none fail", () => {
    const x = extraction({ brand: q("Nike"), logo_on_garment: "NIKE", style_code: q("CW2288-111") });
    const r = runChecks(x, product(), noEra);
    expect(r.checks.filter((c) => c.status === "pass")).toHaveLength(3);
    expect(r.verdict).toBe("consistent");
  });

  it.each([
    ["Nike", "624039-100", "pass"],
    ["Nike", "CW2288-111", "pass"],
    ["Nike", "CW228-11", "warn"],
    ["adidas", "GY1234", "pass"],
    ["Adidas", "B37571", "pass"],
    ["Adidas", "1234-GY", "warn"],
  ])("checks the %s style-code format of %s", (brand, code, status) => {
    const r = runChecks(extraction({ brand: q(brand), style_code: q(code) }), null, noEra);
    expect(r.checks.find((c) => /style.code/i.test(c.title))?.status).toBe(status);
  });

  it("treats one small irregularity as can't tell, two as red flags", () => {
    const one = runChecks(extraction({ brand: q("Nike"), style_code: q("X1") }), null, noEra);
    expect(one.verdict).toBe("cant_tell");
    const two = runChecks(
      extraction({ brand: q("Nike"), style_code: q("X1"), red_flag_observations: [{ note: "Uneven print", photo: 1, severity: "minor" }] }),
      null,
      noEra,
    );
    expect(two.verdict).toBe("red_flags");
  });

  it("doesn't count an unlisted style code as a red flag", () => {
    const r = runChecks(extraction({ brand: q("Levi's"), style_code: q("00501-0193") }), product({ match: "none", sources: [] }), noEra);
    const c = r.checks.find((c) => /not found online/i.test(c.title));
    expect(c?.status).toBe("info");
    expect(r.verdict).toBe("cant_tell");
  });

  it("links RN numbers to the FTC database", () => {
    const r = runChecks(extraction({ brand: q("Levi's"), rn_number: "12345" }), null, noEra);
    const rn = r.checks.find((c) => c.title.startsWith("RN 12345"));
    expect(rn?.links?.[0].url).toBe("https://rn.ftc.gov/Account/BasicSearch");
  });

  it("warns when dating clues disagree", () => {
    const x = extraction({
      brand: q("Levi's"),
      address: { text: "New York, N.Y.", country: null, us_zip: "none" },
      care: { has_symbols: true, has_words: true, instructions: [] },
      rn_number: "1",
    });
    const r = runChecks(x, null, estimateEra(x));
    expect(r.checks.some((c) => c.title === "Dating clues disagree")).toBe(true);
  });
});
