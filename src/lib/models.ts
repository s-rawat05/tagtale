import { google } from "@ai-sdk/google";
import type { LanguageModel, ToolSet } from "ai";

// Two ways to run the AI steps:
//  1. Vercel AI Gateway (default). On Vercel it authenticates with OIDC, no key needed,
//     but the team must have AI Gateway credit.
//  2. A free Google AI Studio key (no card needed). Set GOOGLE_GENERATIVE_AI_API_KEY and
//     both steps run on Gemini directly, with Google Search grounding for the product lookup.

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
