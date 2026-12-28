import { google } from "@ai-sdk/google";
import type { LanguageModel, ToolSet } from "ai";

// Two ways to run the AI steps:
//  1. Vercel AI Gateway (default). On Vercel it authenticates with OIDC, no key needed,
//     but the team must have AI Gateway credit. Web search uses perplexity/sonar.
//  2. A free Google AI Studio key (no card needed). Set GOOGLE_GENERATIVE_AI_API_KEY and
//     tag reading runs on Gemini directly. The free tier has no Google Search grounding, so
//     web search stays off unless GOOGLE_SEARCH=on (after enabling billing on the project).

const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
export const provider = googleKey ? "google-ai-studio" : "ai-gateway";

const GOOGLE_MODEL = process.env.GOOGLE_MODEL || "gemini-3.5-flash-lite";

export function visionModel(): LanguageModel {
  return googleKey ? google(GOOGLE_MODEL) : process.env.VISION_MODEL || "google/gemini-3.7-flash";
}

export function searchModel(): { model: LanguageModel; tools?: ToolSet } {
  if (googleKey) {
    return { model: google(GOOGLE_MODEL), tools: { google_search: google.tools.googleSearch({}) } };
  }
  return { model: process.env.SEARCH_MODEL || "perplexity/sonar" };
}

// Web search on/off. Off when configured off, on the Google free tier (no grounding), or for
// an hour after a quota error, so scans don't burn the daily limit on searches that will fail.
let searchOffUntil = 0;

export function searchAvailable(): boolean {
  if (process.env.WEB_SEARCH === "off") return false;
  if (googleKey && process.env.GOOGLE_SEARCH !== "on") return false;
  return Date.now() > searchOffUntil;
}

export function noteSearchError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  if (/quota|rate.?limit|resource.?exhausted|429/i.test(msg)) searchOffUntil = Date.now() + 60 * 60 * 1000;
}

/** Test helper. */
export function resetSearchGate() {
  searchOffUntil = 0;
}
