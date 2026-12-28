"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { HighlightCard, Verdict } from "@/lib/types";
import { SourceChip, SOURCE_TEXT } from "./SourceChip";

const STEP = 13; // degrees between cards on the arc

export function ArcCarousel({ cards, verdict }: { cards: HighlightCard[]; verdict: Verdict }) {
  const [active, setActive] = useState(0);
  const go = (d: number) => setActive((a) => (a + d + cards.length) % cards.length);
  const current = cards[active];

  return (
    <div
      className="arc"
      role="group"
      aria-roledescription="carousel"
      aria-label="Report highlights"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
    >
      {cards.map((c, i) => {
        const offset = i - active;
        const hidden = Math.abs(offset) > 3;
        return (
          <button
            key={c.key}
            type="button"
            className={`arc-card${i === active ? " active" : ""}${c.key === "verdict" ? ` v-${verdict}` : ""}`}
            style={{
              transform: `rotate(${offset * STEP}deg)`,
              opacity: hidden ? 0 : undefined,
              zIndex: 10 - Math.abs(offset),
              pointerEvents: hidden ? "none" : undefined,
            }}
            aria-label={`${c.label}: ${c.value}`}
            aria-current={i === active}
            tabIndex={hidden ? -1 : 0}
            onClick={() => setActive(i)}
          >
            <span className="card-label">( {c.label} )</span>
            <span className={`card-value${c.value.length > 22 ? " long" : ""}`}>{c.value}</span>
            <SourceChip source={c.source} />
          </button>
        );
      })}

      <div className="arc-nav">
        <button type="button" aria-label="Previous highlight" onClick={() => go(-1)}>
          <ChevronLeft size={20} />
        </button>
        <button type="button" aria-label="Next highlight" onClick={() => go(1)}>
          <ChevronRight size={20} />
        </button>
      </div>

      <div className="arc-caption" aria-live="polite">
        <h3>{current.label}</h3>
        <p>{current.note ?? SOURCE_TEXT[current.source].long}</p>
      </div>
    </div>
  );
}
