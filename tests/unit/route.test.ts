import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StreamEvent } from "@/lib/types";

const m = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("@/lib/pipeline", () => ({ runPipeline: m.run }));

let ipCounter = 0;
async function post(body: unknown, ip?: string) {
  const { POST } = await import("@/app/api/analyze/route");
  return POST(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip ?? `10.0.0.${++ipCounter}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}
const img = (type = "jpeg", size = 100) => ({ dataUrl: `data:image/${type};base64,${"A".repeat(size)}` });

describe("POST /api/analyze", () => {
  beforeEach(() => {
    m.run.mockReset();
    m.run.mockImplementation(async (_images: unknown, send: (e: StreamEvent) => void) => {
      send({ type: "step", step: "extract" });
      send({ type: "error", message: "stub" });
    });
  });

  it.each([
    ["not JSON", "{oops", 400, /JSON/],
    ["no photos", { images: [] }, 400, /at least one photo/],
    ["too many photos", { images: [img(), img(), img(), img(), img()] }, 400, /up to 4/],
    ["wrong file type", { images: [img("gif")] }, 400, /JPEG, PNG or WebP/],
    ["a photo that's too big", { images: [img("jpeg", 2_900_000)] }, 413, /too large/],
  ])("rejects %s", async (_name, body, status, msg) => {
    const res = await post(body);
    expect(res.status).toBe(status);
    expect((await res.json()).error).toMatch(msg);
    expect(m.run).not.toHaveBeenCalled();
  });

  it("streams NDJSON events from the pipeline", async () => {
    const res = await post({ images: [img(), img("png"), img("webp")] });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/ndjson/);
    const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    expect(lines).toEqual([{ type: "step", step: "extract" }, { type: "error", message: "stub" }]);
    expect(m.run.mock.calls[0][0]).toHaveLength(3);
  });

  it("trims long photo hints", async () => {
    await post({ images: [{ ...img(), hint: "x".repeat(500) }] });
    expect(m.run.mock.calls[0][0][0].hint).toHaveLength(40);
  });

  it("rate-limits one connection after 12 scans in 10 minutes", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 13; i++) codes.push((await post({ images: [img()] }, "192.168.1.1")).status);
    expect(codes.slice(0, 12).every((c) => c === 200)).toBe(true);
    expect(codes[12]).toBe(429);
  });
});
