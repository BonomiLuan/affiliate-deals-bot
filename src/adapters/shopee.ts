// Shopee Affiliate Open API (GraphQL). Docs: https://affiliate.shopee.com.br/open_api
//
// The `offerLink` returned by productOfferV2 is already an affiliate link, so no extra
// call is needed per deal.

import crypto from 'node:crypto'
import { formatPrice } from '../domain/format.js'
import type { Deal, ShopTier } from '../domain/types.js'
import type { DealSource } from '../ports.js'
import { axiosPost, type HttpPost } from './http.js'

const ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql'

export type ShopeeNode = {
  productName: string
  price: string
  priceMin?: string
  priceDiscountRate: number
  commissionRate?: string
  imageUrl?: string
  offerLink: string
  sales?: number
  ratingStar?: string | number
  shopType?: number[]
}

export type ShopeeOptions = {
  appId: string
  secret: string
  /** Minimum commission rate in percent (e.g. 5 = 5%). */
  minCommissionPct: number
  minRating: number
  minSales: number
  /** Results per keyword (API max 50). */
  limit?: number
  http?: HttpPost
  now?: () => number
}

/** Signature required by the API: SHA256(appId + timestamp + payload + secret). */
export function buildAuthHeader(appId: string, secret: string, body: string, timestamp: number): string {
  const signature = crypto.createHash('sha256').update(`${appId}${timestamp}${body}${secret}`).digest('hex')
  return `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`
}

/**
 * The keyword is serialized with JSON.stringify so quotes or backslashes in a niche
 * file cannot break out of the GraphQL string.
 */
export function buildSearchQuery(keyword: string, limit: number): string {
  return `query {
  productOfferV2(keyword: ${JSON.stringify(keyword)}, limit: ${Math.min(Math.max(1, limit), 50)}, sortType: 2) {
    nodes { productName price priceMin priceDiscountRate commissionRate imageUrl offerLink sales ratingStar shopType }
  }
}`
}

// shopType is a list (a shop can hold several badges); the best one wins.
export function shopTierOf(shopType: number[] | undefined): ShopTier | undefined {
  if (!shopType?.length) return undefined
  if (shopType.includes(1)) return 'mall'
  if (shopType.includes(4)) return 'starPlus'
  if (shopType.includes(2)) return 'star'
  return undefined
}

export function mapShopeeNode(node: ShopeeNode): Deal {
  const price = parseFloat(node.price)
  const priceMin = node.priceMin !== undefined ? parseFloat(node.priceMin) : NaN
  const rate = node.priceDiscountRate
  const rating = Number(node.ratingStar)
  return {
    title: node.productName.trim(),
    price: formatPrice(price),
    pixPrice: !isNaN(priceMin) && priceMin > 0 && priceMin < price ? formatPrice(priceMin) : undefined,
    oldPrice: rate > 0 && rate < 100 ? formatPrice(price / (1 - rate / 100)) : undefined,
    discountPct: rate > 0 ? rate : undefined,
    buyUrl: node.offerLink,
    imageUrl: node.imageUrl || undefined,
    sales: typeof node.sales === 'number' ? node.sales : undefined,
    rating: rating > 0 ? rating : undefined,
    shopTier: shopTierOf(node.shopType),
    marketplace: 'shopee',
  }
}

export class ShopeeSource implements DealSource {
  readonly marketplace = 'shopee' as const
  private readonly http: HttpPost
  private readonly now: () => number

  constructor(private readonly opts: ShopeeOptions) {
    this.http = opts.http ?? axiosPost
    this.now = opts.now ?? Date.now
  }

  /** Hard filters that do not depend on the niche: has a discount, commission, rating, sales. */
  accepts(node: ShopeeNode): boolean {
    const commission = parseFloat(node.commissionRate ?? '0') * 100
    const rating = Number(node.ratingStar)
    // Missing rating/sales means "unknown", not "bad".
    const ratingOk = !rating || rating >= this.opts.minRating
    const salesOk = typeof node.sales !== 'number' || node.sales >= this.opts.minSales
    return node.priceDiscountRate > 0 && commission >= this.opts.minCommissionPct && ratingOk && salesOk
  }

  async search(keywords: string[]): Promise<Deal[]> {
    const seen = new Set<string>()
    const deals: Deal[] = []
    let failures = 0

    for (const keyword of keywords) {
      try {
        const nodes = await this.query(keyword)
        for (const node of nodes) {
          if (seen.has(node.offerLink) || !this.accepts(node)) continue
          seen.add(node.offerLink)
          deals.push(mapShopeeNode(node))
        }
      } catch (err) {
        failures++
        // One bad keyword should not sink the cycle — but if ALL fail, the source is down.
        if (failures === keywords.length) throw err
      }
    }
    return deals
  }

  private async query(keyword: string): Promise<ShopeeNode[]> {
    const body = JSON.stringify({ query: buildSearchQuery(keyword, this.opts.limit ?? 50) })
    const ts = Math.floor(this.now() / 1000)
    const res = await this.http<{ data?: { productOfferV2?: { nodes?: ShopeeNode[] } }; errors?: { message: string }[] }>(
      ENDPOINT,
      body,
      { 'Content-Type': 'application/json', Authorization: buildAuthHeader(this.opts.appId, this.opts.secret, body, ts) }
    )
    if (res.errors?.length) throw new Error(`Shopee API: ${res.errors[0].message}`)
    return res.data?.productOfferV2?.nodes ?? []
  }
}
