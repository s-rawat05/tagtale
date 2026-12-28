"use client";

import { useRef, useState } from "react";
import { ArrowRight, Check, X, RotateCcw } from "lucide-react";
import type { ProgressStep, Report, StreamEvent } from "@/lib/types";
import { CareIcon, type CareKind } from "./CareIcon";
import { ReportView } from "./ReportView";

type SlotKey = "brand" | "care" | "garment" | "logo";
const SLOTS: { key: SlotKey; title: string; hint: string; need: string }[] = [
  { key: "brand", title: "Brand label", hint: "The label with the brand name, usually at the neck or waist", need: "Needed" },
  { key: "care", title: "Care or price tag", hint: "The side-seam care tag, or the MRP tag on new clothes", need: "Recommended" },
  { key: "garment", title: "Whole piece", hint: "The front of the item, laid flat", need: "Optional" },
  { key: "logo", title: "Logo or code", hint: "A logo, style code or barcode up close", need: "Optional" },
];

const STEPS: { step: Exclude<ProgressStep, "done">; label: string }[] = [
  { step: "extract", label: "Reading the tags" },
  { step: "brand", label: "Looking up the brand" },
  { step: "product", label: "Searching for the exact product" },
  { step: "dating", label: "Working out the era" },
  { step: "checks", label: "Checking for red flags" },
];

const FLOATS: { kind: CareKind; style: React.CSSProperties; dark?: boolean }[] = [
  { kind: "wash", style: { left: "7%", top: "90px", ["--r" as string]: "-12deg" } },
  { kind: "tag", style: { left: "18%", top: "300px", ["--r" as string]: "8deg" }, dark: true },
  { kind: "iron", style: { right: "8%", top: "110px", ["--r" as string]: "10deg" } },
  { kind: "nobleach", style: { right: "19%", top: "330px", ["--r" as string]: "-9deg" }, dark: true },
  { kind: "dryclean", style: { left: "4%", top: "520px", ["--r" as string]: "6deg" } },
  { kind: "needle", style: { right: "4%", top: "540px", ["--r" as string]: "-6deg" } },
];

const HEIC_NAME = /\.(heic|heif)$/i;
const looksHeic = (f: File) => /image\/hei[cf]/i.test(f.type) || HEIC_NAME.test(f.name);

/**
 * Open any photo as a bitmap. JPEG/PNG/WebP decode natively; HEIC/HEIF (iPhone photos)
 * decode natively only in Safari, so elsewhere they're converted in the browser with
 * libheif (loaded only when a HEIC file appears).
 */
async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    /* not natively decodable here — try HEIC below */
  }
  const { heicTo, isHeic } = await import("heic-to/next");
  if (looksHeic(file) || (await isHeic(file).catch(() => false))) {
    try {
      return await heicTo({ blob: file, type: "bitmap" });
    } catch {
      throw new Error(`“${file.name}” looks like an iPhone (HEIC) photo but couldn't be converted. Try exporting it as JPEG.`);
    }
  }
  throw new Error(`“${file.name}” can't be opened here. Use a JPEG, PNG, WebP or HEIC photo.`);
}

/** Shrink a photo in the browser so uploads stay small and fast. */
async function shrink(file: File): Promise<string> {
  const MAX = 1600;
  const bitmap = await decode(file);
  const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function Workbench() {
  const [photos, setPhotos] = useState<Partial<Record<SlotKey, string>>>({});
  const [dragOver, setDragOver] = useState<SlotKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [step, setStep] = useState<ProgressStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const resultsRef = useRef<HTMLElement>(null);

  async function addFiles(files: FileList | File[], startAt: SlotKey) {
    setError(null);
    const list = Array.from(files).filter((f) => f.type.startsWith("image/") || HEIC_NAME.test(f.name));
    if (!list.length) return setError("That file isn't a photo. Add a JPEG, PNG or HEIC photo of the tag.");
    const order = [startAt, ...SLOTS.map((s) => s.key).filter((k) => k !== startAt && !photos[k])];
    const next = { ...photos };
    setPreparing(true);
    try {
      for (let i = 0; i < list.length && i < order.length; i++) next[order[i]] = await shrink(list[i]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That photo couldn't be opened.");
    } finally {
      setPhotos(next);
      setPreparing(false);
    }
  }

  async function analyze() {
    const images = SLOTS.filter((s) => photos[s.key]).map((s) => ({ dataUrl: photos[s.key]!, hint: s.title }));
    if (!images.length) return;
    setBusy(true);
    setError(null);
    setReport(null);
    setStep("extract");
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error ?? `The server returned an error (${res.status}).`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let got: Report | null = null;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as StreamEvent;
          if (ev.type === "step") setStep(ev.step);
          if (ev.type === "error") throw new Error(ev.message);
          if (ev.type === "report") got = ev.report;
        }
      }
      if (!got) throw new Error("The report didn't arrive. Check your connection and try again.");
      setReport(got);
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ block: "start" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
      setStep(null);
    }
  }

  function reset() {
    setPhotos({});
    setReport(null);
    setError(null);
    document.getElementById("scan")?.scrollIntoView({ block: "start" });
  }

  const count = Object.values(photos).filter(Boolean).length;
  const stepIndex = step ? (step === "done" ? STEPS.length : STEPS.findIndex((s) => s.step === step)) : -1;

  return (
    <>
      <section className="soft" id="scan" aria-labelledby="scan-heading">
        {FLOATS.map((f, i) => (
          <span key={i} className={`float-tile${f.dark ? " dark" : ""}`} style={f.style} aria-hidden="true">
            <CareIcon kind={f.kind} color={f.dark ? "#fff" : "#c4241f"} />
          </span>
        ))}

        <h2 className="display" id="scan-heading">
          every label
          <br />
          tells a
          <span className="accent">whole story</span>
        </h2>
        <p className="lede">
          Photograph the tags on any piece, thrifted or new. Tagtale reads them, looks up the brand, searches for the exact product, works out the era and checks for red flags. Every answer shows where it came from.
        </p>

        <div className="scanner">
          <div className="slots">
            {SLOTS.map((s) => {
              const src = photos[s.key];
              return src ? (
                <div key={s.key} className="slot filled">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`${s.title} photo`} />
                  <span className="slot-label">{s.title}</span>
                  <button
                    type="button"
                    className="remove"
                    aria-label={`Remove ${s.title} photo`}
                    onClick={() => setPhotos((p) => ({ ...p, [s.key]: undefined }))}
                    disabled={busy}
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <label
                  key={s.key}
                  className={`slot${dragOver === s.key ? " drag" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(s.key);
                  }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(null);
                    addFiles(e.dataTransfer.files, s.key);
                  }}
                >
                  <input
                    type="file"
                    accept="image/*,.heic,.heif"
                    multiple
                    disabled={busy || preparing}
                    onChange={(e) => {
                      if (e.target.files) addFiles(e.target.files, s.key);
                      e.target.value = "";
                    }}
                  />
                  <span className="slot-need">{s.need}</span>
                  <span className="slot-title">{s.title}</span>
                  <span className="slot-hint">{s.hint}</span>
                </label>
              );
            })}
          </div>

          {busy ? (
            <ol className="progress" aria-live="polite">
              {STEPS.map((s, i) => (
                <li key={s.step} className={i < stepIndex ? "done" : i === stepIndex ? "active" : ""}>
                  <span className="dot" aria-hidden="true">{i < stepIndex ? <Check size={13} /> : null}</span>
                  {s.label}
                </li>
              ))}
            </ol>
          ) : (
            <div className="scan-actions">
              <p className="scan-note" aria-live="polite">
                {preparing
                  ? "Preparing your photo… iPhone (HEIC) photos take a few seconds to convert."
                  : count === 0
                  ? "Add a sharp, close photo of the brand label to start. More tags mean a fuller report."
                  : `${count} photo${count === 1 ? "" : "s"} added. Photos are only used for this scan and aren't stored.`}
              </p>
              <button type="button" className="cta" disabled={count === 0 || preparing} onClick={analyze}>
                Read the tags
                <span className="knob" aria-hidden="true">
                  <ArrowRight size={18} />
                </span>
              </button>
            </div>
          )}
          {error ? (
            <div className="error-box" role="alert">
              {error}
            </div>
          ) : null}
        </div>
      </section>

      {report ? (
        <section className="results" ref={resultsRef} aria-labelledby="report-heading">
          <ReportView report={report} />
          <div className="again">
            <button type="button" className="cta" onClick={reset}>
              Scan another piece
              <span className="knob" aria-hidden="true">
                <RotateCcw size={17} />
              </span>
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}
