// Curation rules that hold for any niche: listings that look like deals but are not
// something a regular shopper wants.
//
// - Wholesale / reseller listings ("preço de atacado", "revenda").
// - Variation-price traps: the listing shows the price of the SMALLEST variation
//   ("kit até 100 peças" for the price of one piece), which inflates the discount.
// - Bulk kits of the same item (21+ units) — party/buffet purchases, not household ones.
//   Consumables legitimately come in big packs, so they are allow-listed by the caller.
//
// Niche-specific junk (spare parts, accessories) belongs in the niche's `exclude` list.

import { normalize } from './text.js'

const CURATION_PATTERNS: RegExp[] = [
  /\b(atacado|revenda|atacadista)\b/,
  /\bpares sortidos\b/,
  /\bkits?\s+(c\/\s*|com\s+)?ate\s+\d+/,
  /\bate\s+\d+\s+(placas|pecas|unidades|pcs)\b/,
  /\b(placas|pecas|unidades)\s+ate\s+\d+/,
]

const BULK_KIT = /\bkits?\s+(c\/\s*|com\s+)?(2[1-9]|[3-9]\d|\d{3,})\b/

export type CurationOptions = {
  /** Terms that mark a consumable, for which big packs are normal (e.g. "pilhas"). */
  consumables?: string[]
}

export function isCuratedOut(title: string | undefined | null, opts: CurationOptions = {}): boolean {
  if (!title) return false
  const t = normalize(title)
  if (CURATION_PATTERNS.some((re) => re.test(t))) return true
  if (!BULK_KIT.test(t)) return false
  const consumables = (opts.consumables ?? []).map(normalize)
  return !consumables.some((c) => t.includes(c))
}
