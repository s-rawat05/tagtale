import type { Extraction } from "./extract";
import type { ProductMatch } from "./product";
import type { AuthCheck, EraEstimate, Verdict } from "./types";

// Step 5: authenticity as an evidence report, never a guarantee.
// Each check says what it looked at; the verdict is one of three cautious states.

const FTC_RN_SEARCH = "https://rn.ftc.gov/Account/BasicSearch";

const STYLE_FORMATS: { brand: RegExp; format: RegExp; example: string; name: string }[] = [
  { brand: /^nike\b|jordan/i, format: /^([A-Z]{2}\d{4}|\d{6})-\d{3}$/, example: "CW2288-111 or 624039-100", name: "Nike" },
  { brand: /^adidas\b/i, format: /^[A-Z]{1,2}\d{4,5}$/, example: "GY1234 or B37571", name: "Adidas" },
];

function simplify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function runChecks(x: Extraction, product: ProductMatch | null, era: EraEstimate): { checks: AuthCheck[]; verdict: Verdict; reason: string } {
  const checks: AuthCheck[] = [];

  if (x.tag_status === "missing_or_unreadable") {
    checks.push({ status: "info", title: "Tags missing or unreadable", detail: "There isn't enough printed evidence to check this item. Try a sharper, closer photo of each label.", source: "seen" });
  } else if (x.tag_status === "partly_cut_or_faded") {
    checks.push({ status: "info", title: "Tags partly cut or faded", detail: "Some evidence is missing, so fewer checks can run. Cut tags are common on thrifted and export-surplus pieces.", source: "seen" });
  }

  // Brand on the label vs. brand shown on the garment.
  if (x.brand && x.logo_on_garment) {
    const a = simplify(x.brand.value);
    const b = simplify(x.logo_on_garment);
    if (a && b && (a.includes(b) || b.includes(a))) {
      checks.push({ status: "pass", title: "Label and logo agree", detail: `The label says “${x.brand.quote}” and the garment shows “${x.logo_on_garment}”.`, source: "tag" });
    } else {
      checks.push({ status: "warn", severity: "major", title: "Label and logo don't match", detail: `The label says “${x.brand.quote}” but the garment shows “${x.logo_on_garment}”.`, source: "tag" });
    }
  }

  // Style-code format for brands whose format is well known.
  if (x.brand && x.style_code) {
    const rule = STYLE_FORMATS.find((r) => r.brand.test(x.brand!.value));
    if (rule) {
      const code = x.style_code.value.trim().toUpperCase();
      if (rule.format.test(code)) {
        checks.push({ status: "pass", title: `${rule.name} style-code format fits`, detail: `“${code}” follows ${rule.name}'s usual pattern (e.g. ${rule.example}).`, source: "rule" });
      } else {
        checks.push({ status: "warn", severity: "minor", title: `Unusual ${rule.name} style code`, detail: `“${code}” doesn't follow ${rule.name}'s usual pattern (e.g. ${rule.example}). It may be misread — check the photo.`, source: "rule" });
      }
    }
  }

  // Does the code exist as a real product?
  if (product) {
    if (product.match === "exact") {
      checks.push({ status: "pass", title: "Matches a real product listing", detail: product.note ?? "A web page shows the same style code or barcode.", source: "web", links: product.sources.slice(0, 3) });
    } else if (x.style_code) {
      checks.push({ status: "info", title: "Style code not found online", detail: `No page confirmed “${x.style_code.value}”. That alone isn't a red flag — older and regional items are often unlisted.`, source: "web", links: product.sources.slice(0, 2) });
    }
  }

  if (era.conflict) {
    checks.push({ status: "warn", severity: "minor", title: "Dating clues disagree", detail: "Different tag details point to different periods. This can mean a misread tag, a replaced label, or a reproduction.", source: "rule" });
  }

  if (x.rn_number) {
    checks.push({ status: "info", title: `RN ${x.rn_number}: check the owner`, detail: "RN numbers identify the US company behind a label. Search it on the FTC database and see if the owner fits the brand. Fakes often copy real RNs, so a match proves little on its own.", source: "tag", links: [{ title: "FTC RN database", url: FTC_RN_SEARCH }] });
  }

  for (const f of x.red_flag_observations) {
    checks.push({ status: "warn", severity: f.severity, title: f.severity === "major" ? "Visible problem on the label" : "Small irregularity", detail: `${f.note} (photo ${f.photo})`, source: "seen" });
  }

  const warns = checks.filter((c) => c.status === "warn");
  const passes = checks.filter((c) => c.status === "pass");
  const major = warns.filter((c) => c.severity === "major");

  let verdict: Verdict;
  let reason: string;
  if (!x.brand || x.tag_status === "missing_or_unreadable") {
    verdict = "cant_tell";
    reason = "No readable brand label, so there's nothing to check against.";
  } else if (major.length || warns.length >= 2) {
    verdict = "red_flags";
    reason = `${warns.length} warning${warns.length === 1 ? "" : "s"} found. Look at them closely before you buy.`;
  } else if (passes.length >= 2 && warns.length === 0) {
    verdict = "consistent";
    reason = `${passes.length} independent checks agree and none failed. That's consistent with a genuine item, not proof of one.`;
  } else {
    verdict = "cant_tell";
    reason = warns.length ? "One small irregularity and not enough strong evidence either way." : "Not enough independent checks could run to say more.";
  }
  return { checks, verdict, reason };
}
