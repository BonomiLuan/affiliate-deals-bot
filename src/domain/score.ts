import type { ShopTier } from './types.js'

// Deal score = discount × log10(sales + 10).
//
// Sorting by discount alone posts the most "inflated" listing: a no-name kit at -78%
// with 800 sales beats a trusted product at -66% with 9,000 sales. The log flattens
// the sales scale (10× more sales weighs like +1 on the factor), so the discount still
// matters. Without sales data (Amazon), the factor is neutral and only the discount
// counts — scores are only ever compared within the same marketplace.
export function dealScore(discountPct: number, sales?: number): number {
  if (sales === undefined || sales < 0) return discountPct
  return discountPct * Math.log10(sales + 10)
}

// Above a certain point a bigger discount is a red flag, not a feature: -70%/-90% is
// almost always an inflated "from" price on a cheap generic product. The cap stops
// those from winning, and a small bonus for official/top-rated shops breaks ties.
export const DEFAULT_DISCOUNT_CAP = 40
const SHOP_BONUS: Record<ShopTier, number> = { mall: 1.3, starPlus: 1.3, star: 1.15 }

export function curatedScore(
  discountPct: number,
  sales?: number,
  shopTier?: ShopTier,
  discountCap: number = DEFAULT_DISCOUNT_CAP
): number {
  const bonus = shopTier ? SHOP_BONUS[shopTier] : 1
  return dealScore(Math.min(discountPct, discountCap), sales) * bonus
}
