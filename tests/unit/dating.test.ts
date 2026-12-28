import { describe, expect, it } from "vitest";
import { estimateEra, parseMonthYear } from "@/lib/dating";
import { extraction, q } from "./fixtures";

describe("parseMonthYear", () => {
  it.each([
    ["MFD: 08/2024", { month: 8, year: 2024 }],
    ["Mfg. Aug 2024", { month: 8, year: 2024 }],
    ["Month & Year of Mfg: 07-23", { month: 7, year: 2023 }],
    ["Pkd. March '19", { month: 3, year: 2019 }],
    ["Year of manufacture 1998", { year: 1998 }],
  ])("reads %s", (raw, expected) => {
    expect(parseMonthYear(raw)).toEqual(expected);
  });

  it("returns null when there is no date", () => {
    expect(parseMonthYear("Batch no. AB")).toBeNull();
  });
});

describe("estimateEra", () => {
  it("uses a printed manufacture date as an exact answer", () => {
    const era = estimateEra(extraction({ india: { mrp: "₹999", mfd_or_packed: "MFD: 08/2024", marketed_by: null, manufactured_by: null, imported_by: null, customer_care: null, mentions_gst: true } }));
    expect(era.exact).toBe("08/2024");
    expect(era.label).toBe("08/2024");
    expect(era.confidence).toBe("high");
  });

  it("dates GST price tags to 2017 or later", () => {
    const era = estimateEra(extraction({ india: { mrp: "₹999", mfd_or_packed: null, marketed_by: null, manufactured_by: null, imported_by: null, customer_care: null, mentions_gst: true } }));
    expect(era.from).toBe(2017);
    expect(era.label).toBe("2017 or later");
  });

  it("dates countries that no longer exist", () => {
    const era = estimateEra(extraction({ made_in: q("West Germany", "MADE IN W. GERMANY") }));
    expect(era.to).toBe(1991);
    expect(era.label).toBe("Before 1991");
    expect(era.confidence).toBe("high");
  });

  it("intersects union label and ZIP code clues", () => {
    const era = estimateEra(
      extraction({
        union_label_text: "ACTWU",
        address: { text: "San Francisco, CA 94111", country: null, us_zip: "5-digit" },
        rn_number: "12345",
      }),
    );
    expect(era.label).toBe("1976–1995");
    expect(era.conflict).toBe(false);
    expect(era.hits.map((h) => h.id)).toEqual(expect.arrayContaining(["union_actwu", "zip5"]));
  });

  it("applies US care-symbol rules only to US-market tags", () => {
    const care = { has_symbols: true, has_words: false, instructions: ["Machine wash cold"] };
    expect(estimateEra(extraction({ care, rn_number: "12345" })).from).toBe(1999);
    expect(estimateEra(extraction({ care, made_in: q("Bangladesh") })).label).toBeNull();
  });

  it("flags clues that contradict each other", () => {
    const era = estimateEra(
      extraction({
        address: { text: "New York, N.Y.", country: null, us_zip: "none" },
        care: { has_symbols: true, has_words: true, instructions: ["Wash warm"] },
        rn_number: "12345",
      }),
    );
    expect(era.conflict).toBe(true);
    expect(era.label).toBe("Clues disagree");
  });

  it("uses weak hints only when nothing stronger exists", () => {
    const era = estimateEra(extraction({ website_on_tag: "www.example.com" }));
    expect(era.label).toBe("1994 or later");
    expect(era.confidence).toBe("low");
  });

  it("returns no estimate when there are no clues", () => {
    const era = estimateEra(extraction());
    expect(era.label).toBeNull();
    expect(era.hits).toHaveLength(0);
  });

  it("uses a product release year from the web", () => {
    const era = estimateEra(extraction(), { releaseYear: 2020 });
    expect(era.label).toBe("2020 or later");
    expect(era.confidence).toBe("medium");
  });
});
