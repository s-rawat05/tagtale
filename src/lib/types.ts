// Shared types for the Tagtale report.

/** Where a value came from. Every field in the report carries one of these. */
export type SourceKind =
  | "tag" // read from text printed on the tag in the user's photo
  | "wikidata" // looked up on Wikidata
  | "web" // found on a product page via web search
  | "rule" // derived by a documented dating rule
  | "seen" // observed in the photo by the vision model (not printed text)
  | "estimate" // the AI's general-knowledge estimate (prices only), clearly labelled
  | "none"; // not found

export interface SourceLink {
  title: string;
  url: string;
}

export interface Field {
  label: string;
  value: string | null; // null => "Not found"
  source: SourceKind;
  /** Exact quote from the tag, rule reason, or short note on how the value was found. */
  evidence?: string;
  links?: SourceLink[];
  confidence?: "high" | "medium" | "low";
  /** Hide this row when nothing was found (e.g. India-only fields on a US tag). */
  optional?: boolean;
}

export interface ReportSection {
  id: string;
  title: string;
  fields: Field[];
}

export type CheckStatus = "pass" | "warn" | "info";

export interface AuthCheck {
  status: CheckStatus;
  severity?: "minor" | "major";
  title: string;
  detail: string;
  source: SourceKind;
  links?: SourceLink[];
}

export type Verdict = "consistent" | "red_flags" | "cant_tell";

export interface DatingRuleHit {
  id: string;
  from?: number;
  to?: number;
  confidence: "high" | "medium" | "low";
  reason: string;
}

export interface EraEstimate {
  label: string | null;
  from?: number;
  to?: number;
  exact?: string;
  confidence: "high" | "medium" | "low";
  hits: DatingRuleHit[];
  conflict: boolean;
}

export interface HighlightCard {
  key: string;
  label: string;
  value: string;
  source: SourceKind;
  note?: string;
}

export interface Report {
  id: string;
  createdAt: string;
  summary: string;
  verdict: Verdict;
  verdictReason: string;
  highlights: HighlightCard[];
  sections: ReportSection[];
  checks: AuthCheck[];
  era: EraEstimate;
  photos: { index: number; kind: string; readable: boolean; transcription: string }[];
  warnings: string[]; // pipeline notes, e.g. "web search unavailable"
}

export type ProgressStep = "extract" | "brand" | "product" | "dating" | "checks" | "done";

export type StreamEvent =
  | { type: "step"; step: ProgressStep }
  | { type: "report"; report: Report }
  | { type: "error"; message: string };
