import type { SourceKind } from "@/lib/types";

export const SOURCE_TEXT: Record<SourceKind, { chip: string; long: string }> = {
  tag: { chip: "From the tag", long: "Read from text printed on the tag in your photo." },
  wikidata: { chip: "Wikidata", long: "Looked up on Wikidata, the open knowledge base." },
  web: { chip: "Web match", long: "Found on a product page by web search." },
  rule: { chip: "Rule", long: "Worked out with a documented rule from the tag details." },
  seen: { chip: "Seen in photo", long: "Observed in the photo by the vision model, not printed text." },
  estimate: { chip: "AI estimate", long: "Price ranges only: the AI's estimate from the brand, item and condition. Not a live price, so check before you pay." },
  none: { chip: "Not found", long: "No source had this, so it's left blank." },
};

export function SourceChip({ source }: { source: SourceKind }) {
  return <span className={`chip chip-${source}`}>{SOURCE_TEXT[source].chip}</span>;
}
