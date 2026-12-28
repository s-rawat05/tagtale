import { generateText, Output } from "ai";
import { z } from "zod";
import { visionModel } from "./models";

// Step 1: read the tags. The vision model only transcribes and structures what is
// visibly printed. It is told not to use outside knowledge, so every value here can
// be traced back to a quote in a photo.

const Quoted = z.object({
  value: z.string().describe("The value, normalised (e.g. 'Bangladesh', 'Levi's')."),
  quote: z.string().describe("Exact text copied from the photo that shows this value."),
  photo: z.number().int().describe("1-based index of the photo the quote is in."),
});

export const ExtractionSchema = z.object({
  photos: z
    .array(
      z.object({
        photo: z.number().int(),
        kind: z.enum(["brand_label", "care_tag", "price_tag", "garment", "logo", "other"]),
        readable: z.boolean(),
        transcription: z
          .string()
          .describe("All legible text in this photo, copied line by line. Empty if none."),
      }),
    )
    .describe("One entry per photo, in the order given."),
  tag_status: z
    .enum(["intact", "partly_cut_or_faded", "missing_or_unreadable"])
    .describe("State of the tags across all photos."),
  brand: Quoted.nullable().describe(
    "The full brand name exactly as printed, with every word of it (e.g. 'Bonkers Corner', not 'Bonkers'; 'Allen Solly', not 'Allen'). Read stylised logos completely. Null if no label shows it.",
  ),
  line_or_subbrand: Quoted.nullable().describe("Sub-brand or product line printed on the label, if any."),
  logo_on_garment: z
    .string()
    .nullable()
    .describe("Brand name visible as a logo/print on the garment itself (not the tag). Null if none."),
  garment_type: z.string().nullable().describe("What the item is, e.g. 'denim jacket', 't-shirt'."),
  colors: z.array(z.string()).describe("Main colours of the garment."),
  made_in: Quoted.nullable().describe("Country from a 'Made in ...' line only. Never guess."),
  fibres: z
    .array(
      z.object({
        fibre: z.string(),
        percent: z.number().nullable(),
        part: z.string().nullable().describe("e.g. 'shell', 'lining'. Null if not stated."),
      }),
    )
    .describe("Fibre content exactly as printed. Empty if not printed."),
  size: z
    .object({
      value: z.string(),
      system: z.enum(["US", "UK", "EU", "IN", "letter", "waist_length", "other", "unknown"]),
      quote: z.string(),
    })
    .nullable(),
  rn_number: z.string().nullable().describe("Digits after 'RN' if printed, e.g. '54023'."),
  ca_number: z.string().nullable().describe("Digits after 'CA' registration if printed."),
  wpl_number: z.string().nullable().describe("Digits after 'WPL' if printed."),
  style_code: Quoted.nullable().describe(
    "Style / article / product code printed on a tag (e.g. 'CW2288-111', 'GY1234', '00501-0193'). Null if none.",
  ),
  barcode_digits: z.string().nullable().describe("Digits printed under a barcode, if legible."),
  care: z
    .object({
      has_symbols: z.boolean().describe("Laundry care symbols are printed."),
      has_words: z.boolean().describe("Care instructions are written in words."),
      instructions: z.array(z.string()).describe("Each instruction in plain English, decoded from words or symbols."),
    })
    .nullable()
    .describe("Null if no care information is visible."),
  union_label_text: z
    .string()
    .nullable()
    .describe("Text of a union label (e.g. ILGWU, ACTWU, UNITE, UNITE HERE) if visible."),
  address: z
    .object({
      text: z.string(),
      country: z.string().nullable().describe("Country only if written in the address."),
      us_zip: z.enum(["none", "5-digit", "zip+4", "not_us"]),
    })
    .nullable()
    .describe(
      "A company address printed on a care, content or price tag. Ignore place names that are part of a logo, leather patch or heritage branding (e.g. 'San Francisco, Cal.' on a jeans patch). Null if none.",
    ),
  website_on_tag: z.string().nullable().describe("A website or email printed on the tag."),
  qr_code_present: z.boolean(),
  india: z
    .object({
      mrp: z.string().nullable().describe("MRP exactly as printed, e.g. '₹1,999 (Incl. of all taxes)'."),
      mfd_or_packed: z.string().nullable().describe("Month/year of manufacture, packing or import as printed."),
      marketed_by: z.string().nullable(),
      manufactured_by: z.string().nullable(),
      imported_by: z.string().nullable(),
      customer_care: z.string().nullable(),
      mentions_gst: z.boolean(),
    })
    .nullable()
    .describe("Fields from an Indian MRP / price tag. Null if there is no such tag."),
  condition_notes: z
    .array(z.string())
    .describe("Visible wear: stains, fading, pilling, holes, repairs. Empty if none visible."),
  price_estimate: z
    .object({
      currency: z.string().describe("ISO currency code. 'INR' unless the tag's MRP shows another currency."),
      new_low: z.number().nullable().describe("Low end of the usual price for this item new."),
      new_high: z.number().nullable().describe("High end of the usual price for this item new."),
      secondhand_low: z.number().nullable().describe("Low end of a fair second-hand price, given the visible condition."),
      secondhand_high: z.number().nullable().describe("High end of a fair second-hand price, given the visible condition."),
      basis: z.string().describe("One short sentence on what the estimate rests on: brand price tier, item type, material, printed MRP, visible condition."),
    })
    .nullable()
    .describe(
      "THE ONLY FIELD WHERE YOU MAY USE GENERAL KNOWLEDGE. Typical prices in India for this brand and item type. If an MRP is printed, the new range must centre on it. Null if you don't know this brand's prices.",
    ),
  red_flag_observations: z
    .array(
      z.object({
        note: z.string(),
        photo: z.number().int(),
        severity: z.enum(["minor", "major"]),
      }),
    )
    .describe(
      "Only concrete, visible problems: brand name misspelled, label text with spelling or grammar errors, logo shape or font that differs between labels on this item, blurred/uneven printing, crooked or loose label stitching. Do not judge authenticity overall. Empty if none.",
    ),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

const SYSTEM = `You read clothing labels and tags from photos for a tag-reading tool.

Rules:
- Transcribe only what is visibly printed or sewn. Do not use outside knowledge about brands, factories or products.
- Never guess a value. If text is unreadable, cut off, or absent, use null (or an empty list).
- 'made_in' comes only from a "Made in ..." / "Product of ..." / "Country of origin" line.
- Every quote must be text you can actually see in the photo, copied exactly (keep original spelling and capitalisation).
- Decode care symbols into plain English only when you can see them clearly.
- 'garment_type', 'colors', 'condition_notes' and 'logo_on_garment' are observations of the garment, not tag text.
- For red flags, report only specific visible problems. Being unfamiliar with a label design is not a red flag.
- Read the brand name in full, every word, exactly as printed. Never shorten it to a more famous name.
- Exception: 'price_estimate' is the one field where you may use general knowledge of typical prices. It is shown to users as an estimate. Leave it null if you don't know the brand.`;

export async function extractFromPhotos(
  images: { dataUrl: string; hint?: string }[],
): Promise<Extraction> {
  const content: (
    | { type: "text"; text: string }
    | { type: "file"; data: string; mediaType: string }
  )[] = [
    {
      type: "text",
      text: `There are ${images.length} photo(s) of one clothing item. Read all tags and labels and fill in the schema.`,
    },
  ];
  images.forEach((img, i) => {
    const match = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(img.dataUrl);
    if (!match) throw new Error(`Photo ${i + 1} is not a valid image.`);
    content.push({
      type: "text",
      text: `Photo ${i + 1}${img.hint ? ` (the user says this shows: ${img.hint})` : ""}:`,
    });
    content.push({ type: "file", data: match[2], mediaType: match[1] });
  });

  const { output } = await generateText({
    model: visionModel(),
    system: SYSTEM,
    messages: [{ role: "user", content }],
    output: Output.object({ schema: ExtractionSchema }),
    temperature: 0,
    maxRetries: 1,
  });
  // Models sometimes repeat or invent photo entries; keep one per photo actually sent.
  const seen = new Set<number>();
  const photos = output.photos.filter((p) => p.photo >= 1 && p.photo <= images.length && !seen.has(p.photo) && seen.add(p.photo));
  return { ...output, photos };
}
