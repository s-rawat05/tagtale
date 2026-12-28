import { extractFromPhotos, type Extraction } from "./extract";
import { lookupBrand, type BrandFacts } from "./wikidata";
import { findBrandOnWeb, findProduct, type ProductMatch } from "./product";
import { noteSearchError, searchAvailable } from "./models";
import { estimateEra } from "./dating";
import { runChecks } from "./authenticity";
import { buildReport } from "./report";
import type { StreamEvent } from "./types";

// The full scan: read tags, then brand + product lookups in parallel, then era,
// checks and report. Progress goes through `send` so the UI can show real steps.

function friendlyAIError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/credit card|customer_verification_required/i.test(msg)) {
    return "AI isn't switched on for this deployment yet. The owner needs to add a card in Vercel to unlock the free AI Gateway credit, or set a free Google AI Studio key as GOOGLE_GENERATIVE_AI_API_KEY.";
  }
  if (/oidc|api key|unauthori[sz]ed|authentication|401|403/i.test(msg)) {
    return "The tag reader isn't connected to AI Gateway. On Vercel this works automatically; when running locally, add AI_GATEWAY_API_KEY to .env.local.";
  }
  if (/exceeded your current quota|rate.?limit|resource.?exhausted|429/i.test(msg)) {
    return "The AI's free daily limit is used up. Try again later (free Google AI Studio keys reset daily), or switch the deployment to Vercel AI Gateway credit.";
  }
  if (/credit|insufficient|quota|payment|402/i.test(msg)) {
    return "The AI Gateway account is out of credits. Add credits in the Vercel dashboard, then try again.";
  }
  return `The tag reader failed: ${msg.slice(0, 200)}`;
}

export async function runPipeline(images: { dataUrl: string; hint?: string }[], send: (e: StreamEvent) => void): Promise<void> {
  const warnings: string[] = [];
  try {
    send({ type: "step", step: "extract" });
    let x: Extraction;
    try {
      x = await extractFromPhotos(images);
    } catch (err) {
      console.error("extract failed", err);
      send({ type: "error", message: friendlyAIError(err) });
      return;
    }

    send({ type: "step", step: "brand" });
    const searchFailed = (what: string) => (err: unknown) => {
      console.error(`${what} failed`, err);
      noteSearchError(err);
      const m = err instanceof Error ? err.message : String(err);
      warnings.push(
        /quota|rate.?limit|429/i.test(m)
          ? `${what} is over its limit (free AI tiers allow very few searches), so those details are missing.`
          : `${what} didn't respond, so those details are missing.`,
      );
      return null;
    };
    const canSearch = searchAvailable();
    if (x.brand && !canSearch) warnings.push("Web search is off on this deployment (the free AI tier doesn't include it), so exact product details and listing prices aren't looked up.");

    // Wikidata first; if the brand isn't there, a sourced web lookup when search is available.
    const brandP: Promise<BrandFacts | null> = x.brand
      ? lookupBrand(x.brand.value)
          .catch((err) => {
            console.error("wikidata failed", err);
            warnings.push("Brand lookup (Wikidata) didn't respond, so brand facts are missing.");
            return null;
          })
          .then((b) => (b || !canSearch ? b : findBrandOnWeb(x).catch(searchFailed("Brand web search"))))
      : Promise.resolve(null);

    const productP: Promise<ProductMatch | null> = x.brand && canSearch ? findProduct(x).catch(searchFailed("Product web search")) : Promise.resolve(null);

    const brand = await brandP;
    send({ type: "step", step: "product" });
    const product = await productP;

    send({ type: "step", step: "dating" });
    const era = estimateEra(x, { releaseYear: product?.match === "exact" ? product.releaseYear : null });

    send({ type: "step", step: "checks" });
    const { checks, verdict, reason } = runChecks(x, product, era);

    const report = buildReport({ x, brand, product, era, checks, verdict, verdictReason: reason, warnings });
    send({ type: "step", step: "done" });
    send({ type: "report", report });
  } catch (err) {
    console.error("analyze failed", err);
    send({ type: "error", message: "Something broke while building the report. Try again with fewer or clearer photos." });
  }
}
