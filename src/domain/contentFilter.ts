// Safety net applied to EVERY deal, in every niche, before anything else.
//
// Marketplace recommendation engines are unpredictable: even with clean keywords,
// they sometimes return adult products or supplements in capsules. This is the central
// defense, so it does not depend on each niche's exclude list being complete.
//
// Short terms use word boundaries so "canal" or "analgesico" never match "anal".

import { normalize } from './text.js'

const BLOCKED_PATTERNS: RegExp[] = [
  /\banal\b/,
  /plug\s+(anal|de\s+cauda|cauda|butt)/,
  /\bbutt\s*plug\b/,
  /vibrador/,
  /vibrator/,
  /masturba/,
  /\bconsolo\b/,
  /consolador/,
  /\bdildo\b/,
  /\bpenis\b/,
  /anel\s+peniano/,
  /sex[\s-]*shop/,
  /\bsexo\b/,
  /sexual/,
  /erotic/,
  /fetiche/,
  /\bbdsm\b/,
  /sadomaso/,
  /pompoar/,
  /lubrificante\s+(intimo|sexual)/,
  /gel\s+lubrificante/,
  // Supplements / "slimming" capsules: regulated products, out of scope for a deals feed.
  /\bcapsulas?\b/,
  /encapsulad[oa]s?/,
]

/** True when the title contains adult or otherwise inappropriate content. */
export function isBlockedTitle(title: string | undefined | null): boolean {
  if (!title) return false
  const t = normalize(title)
  return BLOCKED_PATTERNS.some((re) => re.test(t))
}
