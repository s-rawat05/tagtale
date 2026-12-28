// Step 2: brand facts from Wikidata (free, no key). Every value links back to the
// Wikidata item so a judge or user can check it.

const API = "https://www.wikidata.org/w/api.php";
const UA = "Tagtale/0.1 (student hackathon project; https://github.com/s-rawat05/tagtale)";

const BRAND_WORDS =
  /(cloth|fashion|apparel|brand|retail|company|footwear|sportswear|denim|garment|textile|luxury|outdoor|wear|shoe|design house|manufacturer|corporation|chain|label)/i;

export interface BrandFacts {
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
}

async function findBrand(name: string): Promise<SearchHit | null> {
  const data = await wd({
    action: "wbsearchentities",
    search: name,
    language: "en",
    uselang: "en",
    type: "item",
    limit: "8",
  });
  const hits = (data.search as SearchHit[] | undefined) ?? [];
  const target = norm(name);
  let best: { hit: SearchHit; score: number } | null = null;
  for (const hit of hits) {
    let score = 0;
    const label = norm(hit.label ?? "");
    if (label === target) score += 3;
    else if (label.startsWith(target) || target.startsWith(label)) score += 1;
    if (hit.description && BRAND_WORDS.test(hit.description)) score += 3;
    if (!best || score > best.score) best = { hit, score };
  }
  // Require a brand-like description AND a name match, so "Gap" doesn't resolve to a gap in a fence.
  return best && best.score >= 4 ? best.hit : null;
}

function claimIds(entity: Json, prop: string): string[] {
  const claims = (entity.claims as Record<string, Json[]> | undefined)?.[prop] ?? [];
  const ids: string[] = [];
  for (const c of claims) {
    const v = (c as { mainsnak?: { datavalue?: { value?: { id?: string } } } }).mainsnak?.datavalue?.value;
    if (v && typeof v === "object" && v.id) ids.push(v.id);
  }
  return ids;
}

function claimString(entity: Json, prop: string): string | null {
  const claims = (entity.claims as Record<string, Json[]> | undefined)?.[prop] ?? [];
  const v = (claims[0] as { mainsnak?: { datavalue?: { value?: unknown } } } | undefined)?.mainsnak?.datavalue?.value;
  return typeof v === "string" ? v : null;
}

function claimYear(entity: Json, prop: string): number | null {
  const claims = (entity.claims as Record<string, Json[]> | undefined)?.[prop] ?? [];
  const v = (claims[0] as { mainsnak?: { datavalue?: { value?: { time?: string } } } } | undefined)?.mainsnak?.datavalue
    ?.value;
  const m = v?.time ? /^[+-](\d{1,4})-/.exec(v.time) : null;
  return m ? Number(m[1]) : null;
}

export async function lookupBrand(name: string): Promise<BrandFacts | null> {
  const hit = await findBrand(name);
  if (!hit) return null;

  const data = await wd({
    action: "wbgetentities",
    ids: hit.id,
    props: "labels|descriptions|claims",
    languages: "en",
  });
  const entity = (data.entities as Record<string, Json>)[hit.id];
  if (!entity) return null;

  const props = { P495: claimIds(entity, "P495"), P17: claimIds(entity, "P17"), P159: claimIds(entity, "P159"), P749: claimIds(entity, "P749"), P127: claimIds(entity, "P127"), P112: claimIds(entity, "P112") };
  const allIds = [...new Set(Object.values(props).flat())].slice(0, 45);

  const labels: Record<string, string> = {};
  if (allIds.length) {
    const lab = await wd({ action: "wbgetentities", ids: allIds.join("|"), props: "labels", languages: "en" });
    for (const [id, e] of Object.entries((lab.entities as Record<string, Json>) ?? {})) {
      const l = (e.labels as Record<string, { value: string }> | undefined)?.en?.value;
      if (l) labels[id] = l;
    }
  }
  const first = (ids: string[]) => (ids[0] && labels[ids[0]]) || null;

  return {
    qid: hit.id,
    label: (entity.labels as Record<string, { value: string }>)?.en?.value ?? hit.label ?? name,
    description: (entity.descriptions as Record<string, { value: string }>)?.en?.value ?? null,
    wikidataUrl: `https://www.wikidata.org/wiki/${hit.id}`,
    countryOfOrigin: first(props.P495),
    country: first(props.P17),
    headquarters: first(props.P159),
    inceptionYear: claimYear(entity, "P571"),
    parent: first(props.P749),
    ownedBy: first(props.P127),
    founders: props.P112.map((id) => labels[id]).filter(Boolean).slice(0, 3),
    website: claimString(entity, "P856"),
  };
}
