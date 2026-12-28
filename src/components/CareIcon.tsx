// Laundry-care symbols drawn as simple line icons. Used as decorative tiles.

export type CareKind = "wash" | "iron" | "nobleach" | "dryclean" | "tumble" | "dryflat" | "tag" | "needle";

export function CareIcon({ kind, color = "#fff" }: { kind: CareKind; color?: string }) {
  const p = { fill: "none", stroke: color, strokeWidth: 3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      {kind === "wash" && (
        <>
          <path {...p} d="M6 16 L10 38 H38 L42 16" />
          <path {...p} d="M6 16 C11 12 14 20 19 16 C24 12 27 20 32 16 C36 13 39 18 42 16" />
          <text x="24" y="33" textAnchor="middle" fontSize="11" fontWeight="700" fill={color} fontFamily="system-ui">30</text>
        </>
      )}
      {kind === "iron" && (
        <>
          <path {...p} d="M8 36 H40 L36 22 C35 18 32 16 28 16 H16 C14 16 13 18 14 20 L16 24" />
          <path {...p} d="M8 36 L12 26 H37" />
          <circle cx="25" cy="31" r="2" fill={color} />
        </>
      )}
      {kind === "nobleach" && (
        <>
          <path {...p} d="M24 8 L42 38 H6 Z" />
          <path {...p} d="M10 12 L38 40 M38 12 L10 40" />
        </>
      )}
      {kind === "dryclean" && (
        <>
          <circle {...p} cx="24" cy="24" r="16" />
          <text x="24" y="30" textAnchor="middle" fontSize="16" fontWeight="700" fill={color} fontFamily="system-ui">P</text>
        </>
      )}
      {kind === "tumble" && (
        <>
          <rect {...p} x="8" y="8" width="32" height="32" rx="3" />
          <circle {...p} cx="24" cy="24" r="11" />
          <circle cx="24" cy="24" r="2.4" fill={color} />
        </>
      )}
      {kind === "dryflat" && (
        <>
          <rect {...p} x="8" y="8" width="32" height="32" rx="3" />
          <path {...p} d="M14 24 H34" />
        </>
      )}
      {kind === "tag" && (
        <>
          <path {...p} d="M24 6 L38 16 V40 C38 41 37 42 36 42 H12 C11 42 10 41 10 40 V16 Z" />
          <circle {...p} cx="24" cy="17" r="3" />
          <path {...p} d="M16 28 H32 M16 34 H27" />
        </>
      )}
      {kind === "needle" && (
        <>
          <path {...p} d="M10 38 L36 12" />
          <ellipse {...p} cx="37.5" cy="10.5" rx="2.5" ry="4.5" transform="rotate(45 37.5 10.5)" />
          <path {...p} d="M36 12 C 28 22 14 14 10 26 C 7 34 18 36 22 30" />
        </>
      )}
    </svg>
  );
}
