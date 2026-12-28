import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";
import { buildReport } from "../../src/lib/report";
import { estimateEra } from "../../src/lib/dating";
import { runChecks } from "../../src/lib/authenticity";
import type { StreamEvent } from "../../src/lib/types";
import { brandFacts, extraction, product, q } from "../unit/fixtures";

const LABEL = path.join(__dirname, "fixtures/label.png");
const NOT_A_PHOTO = path.join(__dirname, "fixtures/notes.txt");

function sampleReport() {
  const x = extraction({
    brand: q("Nike", "NIKE"),
    logo_on_garment: "Nike",
    style_code: q("CW2288-111"),
    made_in: q("Vietnam", "MADE IN VIETNAM"),
    fibres: [{ fibre: "cotton", percent: 100, part: null }],
    garment_type: "t-shirt",
    colors: ["white"],
    photos: [{ photo: 1, kind: "brand_label", readable: true, transcription: "NIKE\nMADE IN VIETNAM" }],
  });
  const prod = product();
  const era = estimateEra(x, { releaseYear: prod.releaseYear });
  const { checks, verdict, reason } = runChecks(x, prod, era);
  return buildReport({ x, brand: brandFacts({ label: "Nike" }), product: prod, era, checks, verdict, verdictReason: reason, warnings: [] });
}

function ndjson(events: StreamEvent[]) {
  return events.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

async function mockAnalyze(page: Page, events: StreamEvent[], opts: { status?: number; delayMs?: number; json?: object } = {}) {
  const requests: { images: { dataUrl: string; hint?: string }[] }[] = [];
  await page.route("**/api/analyze", async (route: Route) => {
    requests.push(route.request().postDataJSON());
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    if (opts.json) return route.fulfill({ status: opts.status ?? 400, contentType: "application/json", body: JSON.stringify(opts.json) });
    return route.fulfill({ status: 200, contentType: "application/x-ndjson", body: ndjson(events) });
  });
  return requests;
}

const fullScan = (): StreamEvent[] => [
  { type: "step", step: "extract" },
  { type: "step", step: "brand" },
  { type: "step", step: "product" },
  { type: "step", step: "dating" },
  { type: "step", step: "checks" },
  { type: "step", step: "done" },
  { type: "report", report: sampleReport() },
];

test("home page shows the hero, the scanner and the sources section", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Tag");
  await expect(page.getByRole("img", { name: /Tally/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Read the tags" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: /nothing here/ })).toBeAttached();
  await expect(page.locator(".legend .chip")).toHaveCount(7);
});

test("adding and removing a photo", async ({ page }) => {
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(LABEL);
  await expect(page.getByRole("img", { name: "Brand label photo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Read the tags" })).toBeEnabled();
  await expect(page.getByText("1 photo added")).toBeVisible();
  await page.getByRole("button", { name: "Remove Brand label photo" }).click();
  await expect(page.getByRole("button", { name: "Read the tags" })).toBeDisabled();
});

test("a file that isn't a photo shows a clear error", async ({ page }) => {
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(NOT_A_PHOTO);
  await expect(page.locator(".error-box")).toContainText("isn't a photo");
});

test("a full scan: progress, then the sourced report", async ({ page }) => {
  const requests = await mockAnalyze(page, fullScan(), { delayMs: 800 });
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(LABEL);
  await page.getByRole("button", { name: "Read the tags" }).click();

  await expect(page.getByText("Reading the tags")).toBeVisible();
  await expect(page.getByRole("heading", { name: /the tags say/ })).toBeVisible({ timeout: 10_000 });

  // The photo was shrunk to a JPEG before upload.
  const sent = requests[0].images[0];
  expect(sent.dataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
  expect(sent.hint).toBe("Brand label");
  const dims = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, sent.dataUrl);
  expect(Math.max(...dims)).toBeLessThanOrEqual(1600);

  await expect(page.locator(".summary")).toContainText("Test Runner");
  await expect(page.locator(".arc-card")).toHaveCount(8);
  await expect(page.locator(".rsec")).toHaveCount(8);
  await expect(page.locator(".verdict-word")).toHaveText("Consistent");
  await expect(page.locator(".rsec").first().getByText("From the tag").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Product page" }).first()).toHaveAttribute("href", "https://shop.example.com/p/1");
});

test("the arc carousel moves with buttons and arrow keys", async ({ page }) => {
  await mockAnalyze(page, fullScan());
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(LABEL);
  await page.getByRole("button", { name: "Read the tags" }).click();
  const caption = page.locator(".arc-caption h3");
  await expect(caption).toHaveText("Brand");
  await page.getByRole("button", { name: "Next highlight" }).click();
  await expect(caption).toHaveText("Brand from");
  await page.locator(".arc-card.active").focus();
  await page.keyboard.press("ArrowRight");
  await expect(caption).toHaveText("Made in");
  await page.getByRole("button", { name: "Previous highlight" }).click();
  await page.getByRole("button", { name: "Previous highlight" }).click();
  await page.getByRole("button", { name: "Previous highlight" }).click();
  await expect(caption).toHaveText("Authenticity");
});

test("the transcript opens and 'Scan another piece' resets", async ({ page }) => {
  await mockAnalyze(page, fullScan());
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(LABEL);
  await page.getByRole("button", { name: "Read the tags" }).click();
  await page.getByText("What the tags say, word for word").click();
  await expect(page.locator("details.words pre")).toContainText("MADE IN VIETNAM");
  await page.getByRole("button", { name: "Scan another piece" }).click();
  await expect(page.locator(".results")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Read the tags" })).toBeDisabled();
});

test("an AI setup error is shown and the user can retry", async ({ page }) => {
  await mockAnalyze(page, [
    { type: "step", step: "extract" },
    { type: "error", message: "AI isn't switched on for this deployment yet." },
  ]);
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(LABEL);
  await page.getByRole("button", { name: "Read the tags" }).click();
  await expect(page.locator(".error-box")).toContainText("AI isn't switched on");
  await expect(page.getByRole("button", { name: "Read the tags" })).toBeEnabled();
});

test("a rate-limit response is explained", async ({ page }) => {
  await mockAnalyze(page, [], { status: 429, json: { error: "Too many scans from this connection. Wait a few minutes and try again." } });
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(LABEL);
  await page.getByRole("button", { name: "Read the tags" }).click();
  await expect(page.locator(".error-box")).toContainText("Too many scans");
});

test("the theme switch works and is remembered", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("switch", { name: "Light theme" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "blush");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "blush");
  await expect(page.getByRole("switch", { name: "Light theme" })).toHaveAttribute("aria-checked", "true");
});

test("nothing overflows sideways", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("reduced motion stops the marquee", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const anim = await page.locator(".marquee-track").evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe("none");
});

test("keyboard users can reach the scanner and see focus", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard check runs on desktop");
  await page.goto("/");
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const isFileInput = await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type === "file");
    if (isFileInput) break;
  }
  const focused = await page.evaluate(() => {
    const el = document.activeElement as HTMLInputElement;
    return { type: el.type, outline: getComputedStyle(el.closest(".slot")!).outlineStyle };
  });
  expect(focused.type).toBe("file");
  expect(focused.outline).toBe("solid");
});

test("iPhone HEIC photos are converted and uploaded as JPEG", async ({ page }) => {
  const requests = await mockAnalyze(page, fullScan());
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(path.join(__dirname, "fixtures/label.heic"));
  await expect(page.getByRole("img", { name: "Brand label photo" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Read the tags" }).click();
  await expect(page.getByRole("heading", { name: /the tags say/ })).toBeVisible({ timeout: 10_000 });
  const sent = requests[0].images[0].dataUrl;
  expect(sent.startsWith("data:image/jpeg;base64,")).toBe(true);
  const dims = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, sent);
  expect(dims).toEqual([1200, 1600]); // 3024×4032 shrunk to 1600 on the long side, portrait kept
});

test("a broken HEIC file gets a clear message", async ({ page }) => {
  await page.goto("/");
  await page.locator(".slot input[type=file]").first().setInputFiles(path.join(__dirname, "fixtures/broken.heic"));
  await expect(page.locator(".error-box")).toContainText(/HEIC|can't be opened/, { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Read the tags" })).toBeDisabled();
});
