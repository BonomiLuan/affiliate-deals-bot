export type Marketplace = 'shopee' | 'amazon'

export type Deal = {
  title: string
  /** Current price, already formatted: "R$57,90". */
  price: string
  /** Cheapest variation / cash price, when the marketplace reports one. */
  pixPrice?: string
  /** Price before the discount: "R$199,66". */
  oldPrice?: string
  /** Discount in percent (0–100), when known. */
  discountPct?: number
  coupon?: string
  /** Final affiliate link. */
  buyUrl: string
  imageUrl?: string
  /** Total units sold (Shopee). Used by the score — see score.ts. */
  sales?: number
  /** 0–5 rating (Shopee). */
  rating?: number
  shopTier?: ShopTier
  marketplace: Marketplace
}

/** Shopee shop badge: official store (Mall), Star+ or Star seller. */
export type ShopTier = 'mall' | 'starPlus' | 'star'

/**
 * Per-marketplace tweaks for a niche. Each catalog has its own noise, so the same
 * term can be junk on one marketplace and fine on another.
 * - `exclude` is ADDED to the base list;
 * - every other field REPLACES the base value when present.
 */
export type MarketplaceOverride = {
  keywords?: string[]
  requireAny?: string[]
  requireBrand?: string[]
  exclude?: string[]
}

/** Keywords that only make sense in some months (1–12, in the bot's timezone). */
export type SeasonalKeywords = {
  months: number[]
  /** Added to the niche keywords while in season. */
  keywords?: string[]
  /** Titles containing these terms are rejected while OUT of season. */
  excludeOffSeason?: string[]
}

/**
 * A niche is the unit the bot searches and filters by. Everything that is
 * business-specific lives in the niche file (see keywords.example.json), not in code.
 */
export type Niche = {
  emoji: string
  /** Search terms sent to the marketplace. */
  keywords: string[]
  /** Title must contain at least one of these terms (product type). */
  requireAny?: string[]
  /** Title must ALSO contain one of these brands (filters unknown sellers). */
  requireBrand?: string[]
  /** Title must not contain any of these terms. */
  exclude?: string[]
  /** Minimum price in BRL — catches spare parts that pass the title filter. */
  minPrice?: number
  /** Relative weight when the scheduler picks a niche (default 1). */
  weight?: number
  /** Restrict the niche to some marketplaces (default: all). */
  onlyMarketplaces?: Marketplace[]
  seasonal?: SeasonalKeywords[]
  shopee?: MarketplaceOverride
  amazon?: MarketplaceOverride
}

export type NicheFile = {
  niches: Record<string, Niche>
}
