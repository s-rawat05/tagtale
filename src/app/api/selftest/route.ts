import { runPipeline } from "@/lib/pipeline";
import { lookupBrand } from "@/lib/wikidata";
import { provider } from "@/lib/models";
import type { StreamEvent } from "@/lib/types";

// Temporary end-to-end check used during deployment. Disabled unless SELFTEST_KEY is set.
export const maxDuration = 60;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const key = process.env.SELFTEST_KEY;
  if (!key || url.searchParams.get("key") !== key) return new Response("Not found", { status: 404 });

  const brand = url.searchParams.get("brand");
  if (brand && url.searchParams.get("debug")) {
    const r = await fetch(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbsearchentities", search: brand, language: "en", uselang: "en", type: "item", limit: "25", format: "json" })}`, { headers: { "User-Agent": "Tagtale/0.1 (student hackathon project; https://github.com/s-rawat05/tagtale)" } });
    const j = await r.json();
    return Response.json((j.search ?? []).map((h: { id: string; label?: string; description?: string }) => [h.id, h.label, h.description]));
  }
  if (brand) return Response.json({ provider, brand: await lookupBrand(brand) });

  const file = url.searchParams.get("file");
  if (!file) return Response.json({ error: "file param required" }, { status: 400 });
  const imgRes = await fetch(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=1400`, {
    headers: { "User-Agent": "Tagtale/0.1 (student hackathon project; https://github.com/s-rawat05/tagtale)" },
  });
  if (!imgRes.ok) return Response.json({ error: `image fetch ${imgRes.status}` }, { status: 502 });
  const type = (imgRes.headers.get("content-type") || "image/jpeg").split(";")[0];
  const b64 = Buffer.from(await imgRes.arrayBuffer()).toString("base64");

  const events: StreamEvent[] = [];
  const started = Date.now();
  await runPipeline([{ dataUrl: `data:${type};base64,${b64}`, hint: "Brand label" }], (e) => events.push(e));
  return Response.json({ provider, ms: Date.now() - started, events });
}
