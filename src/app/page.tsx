import { Bookmark, Heart, ArrowRight } from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { CareIcon, type CareKind } from "@/components/CareIcon";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Workbench } from "@/components/Workbench";
import { SourceChip, SOURCE_TEXT } from "@/components/SourceChip";
import type { SourceKind } from "@/lib/types";

const REPO = "https://github.com/s-rawat05/tagtale";

const TILES: { kind: CareKind; cap: string }[] = [
  { kind: "wash", cap: "Wash at 30°" },
  { kind: "tag", cap: "Made in…" },
  { kind: "iron", cap: "Iron on low" },
  { kind: "nobleach", cap: "No bleach" },
  { kind: "needle", cap: "RN, CA, WPL" },
  { kind: "dryclean", cap: "Dry clean" },
  { kind: "tumble", cap: "Tumble dry" },
  { kind: "dryflat", cap: "Dry flat" },
];

const SPARKLES = [
  { left: "12%", top: "18%", s: 22 },
  { left: "84%", top: "14%", s: 18 },
  { left: "22%", top: "52%", s: 14 },
  { left: "76%", top: "46%", s: 24 },
  { left: "8%", top: "78%", s: 16 },
  { left: "90%", top: "72%", s: 14 },
];

const LEGEND: SourceKind[] = ["tag", "wikidata", "web", "rule", "seen", "estimate", "none"];

function Sparkle({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 0 C12.8 7.5 16.5 11.2 24 12 C16.5 12.8 12.8 16.5 12 24 C11.2 16.5 7.5 12.8 0 12 C7.5 11.2 11.2 7.5 12 0Z" fill="currentColor" />
    </svg>
  );
}

export default function Home() {
  return (
    <>
      <header className="topbar">
        <a href="#top">
          <Bookmark size={16} fill="currentColor" /> Tagtale
        </a>
        <a href={REPO} target="_blank" rel="noopener noreferrer">
          Source on GitHub <Heart size={16} fill="currentColor" />
        </a>
      </header>

      <main className="frame" id="top">
        <div className="chrome">
          <a className="pill" href="#scan">
            <span className="serif-i">Tagtale</span>
            <span className="hide-sm">Scan a piece</span>
          </a>
          <ThemeToggle />
          <a className="pill hide-sm" href="#sources">
            How sources work
          </a>
        </div>

        <section className="hero" aria-labelledby="hero-title">
          <h1 className="wordmark" id="hero-title">
            <span>Tag</span>
            <span className="star" aria-hidden="true">✶</span>
            <span>tale</span>
          </h1>
          <div className="mascot-wrap">
            <Mascot />
          </div>
          <div className="strip">
            <span>reads thrifted and new tags</span>
            <span>every answer sourced</span>
          </div>
          <div className="marquee" aria-hidden="true">
            <div className="marquee-track">
              {[...TILES, ...TILES].map((t, i) => (
                <div className="tile" key={i}>
                  <span className="tile-badge">
                    <CareIcon kind={t.kind} />
                  </span>
                  <span className="tile-cap">{t.cap}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <Workbench />

        <section className="stage" id="sources" aria-labelledby="sources-heading">
          {SPARKLES.map((s, i) => (
            <span key={i} className="sparkle" style={{ left: s.left, top: s.top }}>
              <Sparkle size={s.s} />
            </span>
          ))}
          <h2 className="display" id="sources-heading">
            nothing here
            <br />
            is guessed
            <span className="accent">every answer has a source</span>
          </h2>
          <p className="lede">
            The AI only reads what&apos;s printed on the tags. Brand facts come from Wikidata, product details from pages found by web search, and the era from documented tag-history rules. Price ranges without a printed MRP are marked as AI estimates. If no source has an answer, the report says “Not found”.
          </p>
          <div className="legend">
            {LEGEND.map((k) => (
              <div key={k}>
                <SourceChip source={k} />
                <p>{SOURCE_TEXT[k].long}</p>
              </div>
            ))}
          </div>
          <a className="cta" href="#scan">
            Scan a piece
            <span className="knob" aria-hidden="true">
              <ArrowRight size={18} />
            </span>
          </a>
        </section>

        <footer className="footer">
          <svg className="arcs" viewBox="0 0 1600 420" preserveAspectRatio="none" aria-hidden="true">
            <ellipse cx="800" cy="560" rx="900" ry="470" fill="#e5322d" />
            <ellipse cx="800" cy="575" rx="880" ry="440" fill="#7a1a20" />
            <ellipse cx="800" cy="590" rx="860" ry="415" style={{ fill: "var(--deep-bg)" }} />
          </svg>
          <Heart size={22} fill="#e5322d" color="#e5322d" style={{ position: "relative" }} aria-hidden="true" />
          <h2>
            made for
            <br />
            thrift hunters
          </h2>
          <p>Tagtale reads the evidence on clothing tags. It&apos;s a hackathon build, not a certificate of authenticity.</p>
          <nav aria-label="Footer">
            <a href={REPO} target="_blank" rel="noopener noreferrer">
              Source code
            </a>
            <a href="#sources">How sources work</a>
            <a href="#scan">Scan a piece</a>
          </nav>
        </footer>
      </main>
    </>
  );
}
