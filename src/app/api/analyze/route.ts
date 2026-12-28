import { runPipeline } from "@/lib/pipeline";
import type { StreamEvent } from "@/lib/types";

export const maxDuration = 60;

const MAX_PHOTOS = 4;
const MAX_DATAURL_CHARS = 2_800_000; // ~2 MB per photo after the browser shrinks it

// Light per-instance rate limit so a public demo can't burn through AI credits.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 12;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) {
    return Response.json({ error: "Too many scans from this connection. Wait a few minutes and try again." }, { status: 429 });
  }

  let body: { images?: { dataUrl?: string; hint?: string }[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send photos as JSON." }, { status: 400 });
  }
  const images = (body.images ?? []).filter((i) => typeof i?.dataUrl === "string");
  if (!images.length) return Response.json({ error: "Add at least one photo of a tag." }, { status: 400 });
  if (images.length > MAX_PHOTOS) return Response.json({ error: `Use up to ${MAX_PHOTOS} photos.` }, { status: 400 });
  for (const img of images) {
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(img.dataUrl!)) return Response.json({ error: "Photos must be JPEG, PNG or WebP." }, { status: 400 });
    if (img.dataUrl!.length > MAX_DATAURL_CHARS) return Response.json({ error: "One of the photos is too large. Use a photo under 2 MB." }, { status: 413 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: StreamEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await runPipeline(images.map((i) => ({ dataUrl: i.dataUrl!, hint: i.hint?.slice(0, 40) })), send);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
