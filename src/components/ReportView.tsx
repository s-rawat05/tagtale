import { Check, AlertTriangle, Info } from "lucide-react";
import type { Report, Verdict } from "@/lib/types";
import { SourceChip } from "./SourceChip";
import { ArcCarousel } from "./ArcCarousel";

const VERDICT_WORD: Record<Verdict, string> = { consistent: "Consistent", red_flags: "Red flags", cant_tell: "Can't tell" };

export function ReportView({ report }: { report: Report }) {
  return (
    <>
      <h2 className="display" id="report-heading">
        here&apos;s what
        <br />
        the tags say
        <span className="accent">and how we know</span>
      </h2>
      <p className="summary">{report.summary}</p>

      <ArcCarousel cards={report.highlights} verdict={report.verdict} />

      <div className="report">
        {report.sections.map((s) => (
          <section key={s.id} className="rsec" aria-labelledby={`sec-${s.id}`}>
            <h3 id={`sec-${s.id}`}>{s.title}</h3>
            <dl style={{ margin: 0 }}>
              {s.fields.filter((f) => f.value || !f.optional).map((f, i) => (
                <div className="row" key={`${s.id}-${i}`}>
                  <dt>{f.label}</dt>
                  <dd>
                    <span className={`val${f.value ? "" : " missing"}`}>{f.value ?? "Not found"}</span>
                    {f.value ? (
                      <span className="meta">
                        <SourceChip source={f.source} />
                        {f.confidence ? <span className="ev">{f.confidence} confidence</span> : null}
                      </span>
                    ) : null}
                    {f.evidence && f.value ? <span className="ev">{f.evidence}</span> : null}
                    {f.links && f.value ? (
                      <span className="links">
                        {f.links.map((l) => (
                          <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                            {l.title}
                          </a>
                        ))}
                      </span>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}

        <section className="rsec" style={{ gridColumn: "1 / -1" }} aria-labelledby="sec-auth">
          <h3 id="sec-auth">Original or first copy?</h3>
          <div className="verdict-head">
            <span className={`verdict-word ${report.verdict}`}>{VERDICT_WORD[report.verdict]}</span>
            <span className="ev">{report.verdictReason}</span>
          </div>
          {report.checks.length === 0 ? (
            <p className="ev">No checks could run on these photos.</p>
          ) : (
            report.checks.map((c, i) => (
              <div key={i} className={`check ${c.status}`}>
                <span className="ic" aria-hidden="true">
                  {c.status === "pass" ? <Check size={16} /> : c.status === "warn" ? <AlertTriangle size={15} /> : <Info size={15} />}
                </span>
                <div>
                  <strong>
                    {c.title} <SourceChip source={c.source} />
                  </strong>
                  <p>{c.detail}</p>
                  {c.links?.length ? (
                    <span className="links">
                      {c.links.map((l) => (
                        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                          {l.title}
                        </a>
                      ))}
                    </span>
                  ) : null}
                </div>
              </div>
            ))
          )}
          <p className="disclaimer">
            Tagtale checks whether the evidence on the tags hangs together. It can&apos;t prove an item is genuine — good copies copy tags too. For expensive pieces, use a professional authenticator.
          </p>
          {report.warnings.length ? <p className="disclaimer">{report.warnings.join(" ")}</p> : null}
          <details className="words">
            <summary>What the tags say, word for word</summary>
            {report.photos.map((p) => (
              <pre key={p.index}>
                Photo {p.index} ({p.kind.replace("_", " ")}){p.readable ? "" : " — hard to read"}
                {"\n"}
                {p.transcription || "No legible text."}
              </pre>
            ))}
          </details>
        </section>
      </div>
    </>
  );
}
