import type { Deal } from './types.js'

export function formatPrice(raw: string | number): string {
  const num = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.'))
  if (isNaN(num)) return String(raw)
  const [int, cents] = num.toFixed(2).split('.')
  return `R$${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${cents}`
}

/** "R$1.234,56" → 1234.56. Null when it is not a valid positive price. */
export function parseBrlPrice(price: string): number | null {
  const n = parseFloat(price.replace(/R\$\s*/i, '').replace(/\./g, '').replace(',', '.').trim())
  return isNaN(n) || n <= 0 ? null : n
}

/** Cuts the title at a word boundary for display only — the raw title stays intact. */
export function truncateTitle(title: string, maxLength = 100): string {
  const trimmed = title.trim()
  if (trimmed.length <= maxLength) return trimmed
  const cut = trimmed.slice(0, maxLength)
  const lastSpace = cut.lastIndexOf(' ')
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`
}

export const DEFAULT_HEADLINES = [
  '🔥 OFERTA DO DIA!',
  '📉 BAIXOU O PREÇO!',
  '⚡ RELÂMPAGO DE DESCONTO!',
  '👀 OLHA QUE PREÇO BOM!',
  '🛒 DIRETO PRA SUA LISTA!',
]

export type MessageOptions = {
  emoji: string
  /** Optional community link shown in the footer. */
  communityUrl?: string
  headlines?: string[]
  /** Injected for deterministic tests. */
  random?: () => number
}

/**
 * Telegram-ready message (Markdown). The "#Anúncio" tag and the price disclaimer are
 * there on purpose: affiliate posts must be identified as advertising.
 */
export function formatDealMessage(deal: Deal, opts: MessageOptions): string {
  const headlines = opts.headlines?.length ? opts.headlines : DEFAULT_HEADLINES
  const rnd = opts.random ?? Math.random
  const headline = headlines[Math.floor(rnd() * headlines.length)]

  const lines: (string | null)[] = [
    headline,
    '',
    `${opts.emoji} ${truncateTitle(deal.title)}`,
    '',
    deal.coupon ? `🎟️ Cupom: ${deal.coupon}` : null,
    deal.coupon ? '' : null,
    deal.oldPrice ? `❌ De: ~${deal.oldPrice}~` : null,
    deal.pixPrice ? `🔥 A partir de: *${deal.pixPrice}*` : null,
    `✅ Por: *${deal.price}*`,
    '',
    '🛒 Compre aqui ⬇️',
    deal.buyUrl,
    '',
    opts.communityUrl ? '💬 Entre no grupo ⬇️' : null,
    opts.communityUrl ?? null,
    opts.communityUrl ? '' : null,
    '⚠️ Preços podem variar a depender do estoque.',
    '#Anúncio',
  ]
  return lines.filter((l): l is string => l !== null).join('\n').trim()
}
