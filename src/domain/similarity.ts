// "Is this the same product?" by title.
//
// Exact-URL dedupe is not enough: the same product is listed by several sellers (one
// URL each), sold in 127V and 220V versions (two listings), and shows up on Shopee
// and Amazon with slightly different titles. This module compares titles by their
// identifying words instead.

import { normalize } from './text.js'

const STOPWORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'para', 'pra', 'por', 'e', 'em', 'no', 'na',
  'nos', 'nas', 'o', 'a', 'os', 'as', 'um', 'uma', 'kit', 'original', 'novo', 'nova',
  'promocao', 'oferta', 'envio', 'imediato', 'premium', 'cor', 'cores', 'varias', 'unidade',
  'pcs', 'peca', 'pecas', 'unidades', 'un',
])

// Voltage does not make a different product: "(127)", "220V", "Bivolt", "127/220".
const VOLTAGE = /\(\s*(110|127|220|bivolt)[^)]*\)|\b(110|127|220)\s*v?\b|\bbivolt\b/g

/** Normalized title without voltage — the key for exact title dedupe. */
export function variantFreeTitle(title: string): string {
  return normalize(title).replace(VOLTAGE, ' ').replace(/\s+/g, ' ').trim()
}

// Crude stem: drops a plural "s" and a final gender vowel, so "modeladora"/"modelador"
// and "cachos"/"cacho" collapse. Short words (≤ 4 letters) are kept as they are.
function stem(word: string): string {
  let w = word
  if (w.length >= 5 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1)
  if (w.length >= 5 && /[ao]$/.test(w)) w = w.slice(0, -1)
  return w
}

/** Identifying words of a product: no stopwords, no voltage, no short loose numbers. */
export function productTokens(title: string): Set<string> {
  return new Set(
    variantFreeTitle(title)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !/^\d{1,2}$/.test(w))
      .map(stem)
  )
}

/**
 * True when two titles look like the same product:
 * - Jaccard similarity ≥ 0.6 (most words are shared), or
 * - the shorter title is ≥ 80% contained in the longer one with 5+ shared words
 *   (Shopee vs Amazon, where one title is a "decorated" version of the other).
 * The 5-word minimum keeps two different generic products apart.
 */
export function isSameProduct(a: string, b: string): boolean {
  const ta = productTokens(a)
  const tb = productTokens(b)
  if (!ta.size || !tb.size) return false
  let inter = 0
  for (const w of ta) if (tb.has(w)) inter++
  const union = ta.size + tb.size - inter
  if (inter / union >= 0.6) return true
  return inter >= 5 && inter / Math.min(ta.size, tb.size) >= 0.8
}
