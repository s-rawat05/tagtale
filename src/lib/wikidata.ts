// Step 2: brand facts from Wikidata (free, no key). Every value links back to the
// Wikidata item so a judge or user can check it.

const API = "https://www.wikidata.org/w/api.php";
const UA = "Tagtale/0.1 (student hackathon project; https://github.com/s-rawat05/tagtale)";

// The description must be about clothing. Generic words like "brand" or "company" are not
// enough: "Bonkers" the candy brand must never match a "Bonkers Corner" clothing label.
const CLOTHING_WORDS =
  /(cloth|fashion|apparel|garment|\bwear\b|\w+wear\b|footwear|shoe|sneaker|denim|jeans|textile|couture|outfitter|lingerie|knitwear|tailor|boutique|handloom)/i;

// Words that don't change which brand a name refers to.
const NAME_NOISE = /\b(the|co|company|inc|ltd|limited|pvt|private|llc|corp|corporation|clothing|apparel|india|international|group)\b/g;

export interface BrandFacts {
  /** Where these facts came from. */
  source: "wikidata" | "web";
  qid: string;
  label: string;
  description: string | null;
  wikidataUrl: string;
  countryOfOrigin: string | null; // P495
  country: string | null; // P17
  headquarters: string | null; // P159
  inceptionYear: number | null; // P571
  parent: string | null; // P749
  ownedBy: string | null; // P127
  founders: string[]; // P112
  website: string | null; // P856
  /** Pages the facts came from, when source is "web". */
  webSources?: { title: string; url: string }[];
  /** Fields filled from the parent/owner company when the brand item lacks them. */
  fromParent: { label: string; url: string; fields: string[] } | null;
}

type Json = Record<string, unknown>;

async function wd(params: Record<string, string>): Promise<Json> {
  const url = `${API}?${new URLSearchParams({ ...params, format: "json" })}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Wikidata returned ${res.status}`);
  return (await res.json()) as Json;
}

function norm(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

interface SearchHit {
  id: string;
  label?: string;
  description?: string;
  match?: { type?: string; text?: string };
}

export function brandKey(s: string) {
  return norm(s.toLowerCase().replace(/&/g, " and ").replace(NAME_NOISE, " "));
}

/**
 * Accept a hit only if its name (or the alias it matched) is the same brand name as the tag,
 * and its description is about clothing. Otherwise return null: "Not found" beats a wrong brand.
 */
function pickHit(name: string, hits: SearchHit[]): SearchHit | null {
  const target = brandKey(name);
  if (!target) return null;
  for (const hit of hits) {
    const names = [hit.label, hit.match?.text].filter(Boolean).map((n) => brandKey(n!));
    const sameName = names.includes(target);
    const aboutClothing = Boolean(hit.description && CLOTHING_WORDS.test(hit.description));
    if (sameName && aboutClothing) return hit;
  }
  return null;
}

async function findBrand(name: string): Promise<SearchHit | null> {
  // 1. Quick label search.
  const data = await wd({ action: "wbsearchentities", search: name, language: "en", uselang: "en", type: "item", limit: "25" });
  const quick = pickHit(name, (data.search as SearchHit[] | undefined) ?? []);
  if (quick) return quick;

  // 2. Common words like "Zara" bury the brand under people and places, so fall back
  //    to a full-text search that also requires a fashion word.
  const clean = name.replace(/["\\]/g, "");
  const full = await wd({
    action: "query",
    list: "search",
    srsearch: `"${clean}" (clothing OR fashion OR apparel OR retailer OR brand OR footwear OR sportswear OR garment)`,
    srnamespace: "0",
    srlimit: "10",
  });
  const ids = (((full.query as Json | undefined)?.search as { title: string }[] | undefined) ?? []).map((r) => r.title).filter((t) => /^Q\d+$/.test(t));
  if (!ids.length) return null;
  const ents = await wd({ action: "wbgetentities", ids: ids.join("|"), props: "labels|descriptions", languages: "en" });
  const hits: SearchHit[] = ids.map((id) => {
    const e = (ents.entities as Record<string, Json>)[id] ?? {};
    return {
      id,
      label: (e.labels as Record<string, { value: string }> | undefined)?.en?.value,
      description: (e.descriptions as Record<string, { value: string }> | undefined)?.en?.value,
    };
  });
  return pickHit(name, hits);
}

/** Claims for a property, preferred-rank first, deprecated ones dropped. */
function ranked(entity: Json, prop: string): Json[] {
  const claims = (entity.claims as Record<string, Json[]> | undefined)?.[prop] ?? [];
  const rank = (c: Json) => (c.rank === "preferred" ? 0 : c.rank === "deprecated" ? 2 : 1);
  return claims.filter((c) => c.rank !== "deprecated").sort((a, b) => rank(a) - rank(b));
}

function claimIds(entity: Json, prop: string): string[] {
  const claims = ranked(entity, prop);
  const ids: string[] = [];
  for (const c of claims) {
    const v = (c as { mainsnak?: { datavalue?: { value?: { id?: string } } } }).mainsnak?.datavalue?.value;
    if (v && typeof v === "object" && v.id) ids.push(v.id);
  }
  return ids;
}

function claimString(entity: Json, prop: string): string | null {
  const claims = ranked(entity, prop);
  const v = (claims[0] as { mainsnak?: { datavalue?: { value?: unknown } } } | undefined)?.mainsnak?.datavalue?.value;
  return typeof v === "string" ? v : null;
}

function claimYear(entity: Json, prop: string): number | null {
  const claims = ranked(entity, prop);
  const v = (claims[0] as { mainsnak?: { datavalue?: { value?: { time?: string } } } } | undefined)?.mainsnak?.datavalue
    ?.value;
  const m = v?.time ? /^[+-](\d{1,4})-/.exec(v.time) : null;
  return m ? Number(m[1]) : null;
}

type Core = Omit<BrandFacts, "source" | "qid" | "label" | "description" | "wikidataUrl" | "fromParent"> & { parentId: string | null };

async function readEntity(id: string): Promise<{ entity: Json; core: Core } | null> {
  const data = await wd({ action: "wbgetentities", ids: id, props: "labels|descriptions|claims", languages: "en" });
  const entity = (data.entities as Record<string, Json>)[id];
  if (!entity || !entity.claims) return null;

  const props = { P495: claimIds(entity, "P495"), P17: claimIds(entity, "P17"), P159: claimIds(entity, "P159"), P749: claimIds(entity, "P749"), P127: claimIds(entity, "P127"), P112: claimIds(entity, "P112") };
  const allIds = [...new Set(Object.values(props).flat())].slice(0, 45);
  const labels: Record<string, string> = {};
  if (allIds.length) {
    const lab = await wd({ action: "wbgetentities", ids: allIds.join("|"), props: "labels", languages: "en" });
    for (const [qid, e] of Object.entries((lab.entities as Record<string, Json>) ?? {})) {
      const l = (e.labels as Record<string, { value: string }> | undefined)?.en?.value;
      if (l) labels[qid] = l;
    }
  }
  const first = (ids: string[]) => (ids[0] && labels[ids[0]]) || null;
  return {
    entity,
    core: {
      countryOfOrigin: first(props.P495),
      country: first(props.P17),
      headquarters: first(props.P159),
      inceptionYear: claimYear(entity, "P571"),
      parent: first(props.P749),
      ownedBy: first(props.P127),
      founders: props.P112.map((q) => labels[q]).filter(Boolean).slice(0, 3),
      website: claimString(entity, "P856"),
      parentId: props.P749[0] ?? props.P127[0] ?? null,
    },
  };
}

export async function lookupBrand(name: string): Promise<BrandFacts | null> {
  const hit = await findBrand(name);
  if (!hit) return null;
  const read = await readEntity(hit.id);
  if (!read) return null;
  const { entity, core } = read;

  // Brand items (e.g. "Levi's") often keep country, HQ and founding details on the
  // parent company ("Levi Strauss & Co."). Fill only the gaps, and say so.
  let fromParent: BrandFacts["fromParent"] = null;
  const fillable = ["countryOfOrigin", "country", "headquarters", "inceptionYear", "founders", "website"] as const;
  const missing = fillable.filter((k) => (k === "founders" ? core.founders.length === 0 : core[k] === null));
  if (core.parentId && missing.length) {
    const parent = await readEntity(core.parentId).catch(() => null);
    if (parent) {
      const filled: string[] = [];
      for (const k of missing) {
        const v = parent.core[k];
        if (k === "founders" ? (v as string[]).length : v !== null) {
          (core as Record<string, unknown>)[k] = v;
          filled.push(k);
        }
      }
      if (filled.length) {
        fromParent = {
          label: (parent.entity.labels as Record<string, { value: string }>)?.en?.value ?? core.parent ?? core.ownedBy ?? "parent company",
          url: `https://www.wikidata.org/wiki/${core.parentId}`,
          fields: filled,
        };
      }
    }
  }

  return {
    source: "wikidata",
    qid: hit.id,
    label: (entity.labels as Record<string, { value: string }>)?.en?.value ?? hit.label ?? name,
    description: (entity.descriptions as Record<string, { value: string }>)?.en?.value ?? null,
    wikidataUrl: `https://www.wikidata.org/wiki/${hit.id}`,
    countryOfOrigin: core.countryOfOrigin,
    country: core.country,
    headquarters: core.headquarters,
    inceptionYear: core.inceptionYear,
    parent: core.parent,
    ownedBy: core.ownedBy,
    founders: core.founders,
    website: core.website,
    fromParent,
  };
}
