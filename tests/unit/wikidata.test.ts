import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupBrand } from "@/lib/wikidata";

type Ent = { label?: string; description?: string; claims?: Record<string, unknown[]> };
const item = (id: string) => ({ mainsnak: { datavalue: { value: { id } } }, rank: "normal" });
const year = (y: number) => ({ mainsnak: { datavalue: { value: { time: `+${y}-00-00T00:00:00Z` } } }, rank: "normal" });

/** Fake Wikidata API: answers search, full-text search and entity lookups from tables. */
function fakeWikidata(opts: { quick: { id: string; label: string; description?: string; match?: { type: string; text: string } }[]; full?: string[]; entities: Record<string, Ent> }) {
  const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
    expect((init?.headers as Record<string, string>)["User-Agent"]).toMatch(/^Tagtale\//);
    const u = new URL(String(input));
    const p = u.searchParams;
    let body: unknown = {};
    if (p.get("action") === "wbsearchentities") body = { search: opts.quick };
    else if (p.get("action") === "query") body = { query: { search: (opts.full ?? []).map((title) => ({ title })) } };
    else if (p.get("action") === "wbgetentities") {
      const entities: Record<string, unknown> = {};
      for (const id of (p.get("ids") ?? "").split("|")) {
        const e = opts.entities[id];
        if (e) entities[id] = { labels: e.label ? { en: { value: e.label } } : {}, descriptions: e.description ? { en: { value: e.description } } : {}, claims: e.claims ?? {} };
      }
      body = { entities };
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("lookupBrand", () => {
  it("picks the clothing brand, not another thing with the same name", async () => {
    fakeWikidata({
      quick: [
        { id: "Q10", label: "Gap", description: "opening in a wall or fence" },
        { id: "Q20", label: "Gap", description: "American clothing retailer" },
      ],
      entities: {
        Q20: { label: "Gap", description: "American clothing retailer", claims: { P17: [item("Q30")], P571: [year(1969)] } },
        Q30: { label: "United States" },
      },
    });
    const b = await lookupBrand("Gap");
    expect(b).toMatchObject({ qid: "Q20", country: "United States", inceptionYear: 1969, wikidataUrl: "https://www.wikidata.org/wiki/Q20" });
  });

  it("falls back to full-text search when the name is a common word", async () => {
    const fetchMock = fakeWikidata({
      quick: [{ id: "Q1", label: "Zara", description: "female given name" }],
      full: ["Q147662", "Q2"],
      entities: {
        Q147662: { label: "Zara", description: "retailer for clothing and perfumes", claims: { P17: [item("Q29")] } },
        Q2: { label: "Zara Larsson", description: "singer" },
        Q29: { label: "Spain" },
      },
    });
    const b = await lookupBrand("Zara");
    expect(b?.qid).toBe("Q147662");
    expect(b?.country).toBe("Spain");
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("list=search"))).toBe(true);
  });

  it("never turns a clothing label into a same-named candy, show or game", async () => {
    fakeWikidata({
      quick: [
        { id: "Q50", label: "Bonkers", description: "candy brand" },
        { id: "Q51", label: "Bonkers", description: "1993–1994 American animated television series" },
      ],
      full: ["Q50"],
      entities: { Q50: { label: "Bonkers", description: "candy brand" } },
    });
    expect(await lookupBrand("Bonkers Corner")).toBeNull();
    expect(await lookupBrand("Bonkers")).toBeNull();
  });

  it("accepts a match on an alias, ignoring words like Co. or India", async () => {
    fakeWikidata({
      quick: [{ id: "Q60", label: "Levi Strauss & Co.", description: "American clothing company", match: { type: "alias", text: "Levi's" } }],
      entities: { Q60: { label: "Levi Strauss & Co.", description: "American clothing company" } },
    });
    expect((await lookupBrand("Levi's"))?.qid).toBe("Q60");
    fakeWikidata({
      quick: [{ id: "Q61", label: "Peter England", description: "Indian menswear brand" }],
      entities: { Q61: { label: "Peter England", description: "Indian menswear brand" } },
    });
    expect((await lookupBrand("Peter England India"))?.qid).toBe("Q61");
  });

  it("returns null when nothing looks like a brand", async () => {
    fakeWikidata({ quick: [{ id: "Q1", label: "Xyzzy", description: "village" }], full: [], entities: {} });
    expect(await lookupBrand("Xyzzy")).toBeNull();
  });

  it("fills gaps from the parent company and says which fields", async () => {
    fakeWikidata({
      quick: [{ id: "Q5", label: "Levi's", description: "fashion brand of Levi Strauss & Co." }],
      entities: {
        Q5: { label: "Levi's", description: "fashion brand of Levi Strauss & Co.", claims: { P17: [item("Q30")], P127: [item("Q6")] } },
        Q6: { label: "Levi Strauss & Co.", claims: { P159: [item("Q62")], P571: [year(1853)], P112: [item("Q7")] } },
        Q30: { label: "United States" },
        Q62: { label: "San Francisco" },
        Q7: { label: "Levi Strauss" },
      },
    });
    const b = await lookupBrand("Levi's");
    expect(b).toMatchObject({ country: "United States", headquarters: "San Francisco", inceptionYear: 1853, founders: ["Levi Strauss"], ownedBy: "Levi Strauss & Co." });
    expect(b?.fromParent?.fields).toEqual(expect.arrayContaining(["headquarters", "inceptionYear", "founders"]));
    expect(b?.fromParent?.fields).not.toContain("country");
  });

  it("prefers preferred-rank values and skips deprecated ones", async () => {
    fakeWikidata({
      quick: [{ id: "Q8", label: "Zara", description: "clothing retailer" }],
      entities: {
        Q8: {
          label: "Zara",
          description: "clothing retailer",
          claims: {
            P159: [
              { mainsnak: { datavalue: { value: { id: "Q100" } } }, rank: "deprecated" },
              { mainsnak: { datavalue: { value: { id: "Q101" } } }, rank: "normal" },
              { mainsnak: { datavalue: { value: { id: "Q102" } } }, rank: "preferred" },
            ],
          },
        },
        Q100: { label: "Old HQ" },
        Q101: { label: "Perpignan" },
        Q102: { label: "Arteixo" },
      },
    });
    expect((await lookupBrand("Zara"))?.headquarters).toBe("Arteixo");
  });
});
