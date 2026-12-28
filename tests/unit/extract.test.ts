import { describe, expect, it, vi } from "vitest";
import type { LanguageModel } from "ai";
import { extraction, q, textModel } from "./fixtures";

const state = vi.hoisted(() => ({ model: null as unknown }));
vi.mock("@/lib/models", () => ({
  visionModel: () => state.model as LanguageModel,
  searchModel: () => ({ model: state.model as LanguageModel }),
  provider: "test",
}));

import { extractFromPhotos } from "@/lib/extract";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("extractFromPhotos", () => {
  it("sends every photo as an image part and parses the structured answer", async () => {
    const expected = extraction({ brand: q("Zara", "ZARA"), made_in: q("Morocco", "MADE IN MOROCCO") });
    const model = textModel(JSON.stringify(expected));
    state.model = model;
    const out = await extractFromPhotos([{ dataUrl: PNG, hint: "Brand label" }, { dataUrl: PNG }]);
    expect(out.brand?.value).toBe("Zara");
    expect(out.made_in?.quote).toBe("MADE IN MOROCCO");

    const prompt = (model as unknown as { doGenerateCalls: { prompt: { role: string; content: { type: string; mediaType?: string; text?: string }[] }[] }[] }).doGenerateCalls[0].prompt;
    const user = prompt.find((m) => m.role === "user")!;
    expect(user.content.filter((p) => p.type === "file")).toHaveLength(2);
    expect(user.content.some((p) => p.text?.includes("the user says this shows: Brand label"))).toBe(true);
  });

  it("drops photo entries the model repeated or invented", async () => {
    const out = extraction({
      photos: [
        { photo: 1, kind: "brand_label", readable: true, transcription: "A" },
        { photo: 1, kind: "other", readable: true, transcription: "A again" },
        { photo: 2, kind: "other", readable: true, transcription: "invented" },
      ],
    });
    state.model = textModel(JSON.stringify(out));
    const res = await extractFromPhotos([{ dataUrl: PNG }]);
    expect(res.photos).toHaveLength(1);
    expect(res.photos[0].transcription).toBe("A");
  });

  it("rejects something that isn't an image", async () => {
    state.model = textModel("{}");
    await expect(extractFromPhotos([{ dataUrl: "data:text/plain;base64,aGk=" }])).rejects.toThrow(/not a valid image/);
  });

  it("fails loudly when the model's answer doesn't match the schema", async () => {
    state.model = textModel(JSON.stringify({ brand: "Zara" }));
    await expect(extractFromPhotos([{ dataUrl: PNG }])).rejects.toThrow();
  });
});
