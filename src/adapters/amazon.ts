// Amazon Creators API (successor of Product Advertising API 5.0), Brazilian marketplace.
// Auth is OAuth 2.0 client_credentials; the token is cached until shortly before it expires.
// Docs: https://associados.amazon.com.br/creatorsapi/docs

import { formatPrice } from '../domain/format.js'
import type { Deal } from '../domain/types.js'
import type { DealSource } from '../ports.js'
import { axiosPost, type HttpPost } from './http.js'

const TOKEN_ENDPOINT = 'https://api.amazon.com/auth/o2/token'
const SEARCH_ENDPOINT = 'https://creatorsapi.amazon/catalog/v1/searchItems'
const MARKETPLACE = 'www.amazon.com.br'
const TOKEN_SCOPE = 'creatorsapi::default'

type Money = { amount?: number }
type Item = {
  asin?: string
  itemInfo?: { title?: { displayValue?: string } }
  offersV2?: { listings?: { price?: { money?: Money; savingBasis?: { money?: Money } } }[] }
  images?: { primary?: { large?: { url?: string } } }
}

export type AmazonOptions = {
  credentialId: string
  credentialSecret: string
  partnerTag: string
  itemsPerKeyword?: number
  http?: HttpPost
  now?: () => number
}

/** The API caps "large" images at ~500px; this suffix swap returns the 1500px version of the same image. */
export function upscaleAmazonImage(url: string): string {
  const m = url.match(/^(https?:\/\/[^\s"'?]+\/images\/I\/[A-Za-z0-9+-]+)\.[^/?]*\.(jpg|jpeg|png|webp|gif)(\?.*)?$/i)
  return m ? `${m[1]}._SL1500_.${m[2]}` : url
}

export function mapAmazonItem(item: Item, partnerTag: string): Deal | null {
  const asin = item.asin
  const title = item.itemInfo?.title?.displayValue?.trim()
  const price = item.offersV2?.listings?.[0]?.price
  const amount = price?.money?.amount
  if (!asin || !/^[A-Z0-9]{10}$/.test(asin) || !title || amount === undefined) return null

  const basis = price?.savingBasis?.money?.amount
  const discountPct = basis && basis > amount ? Math.round((1 - amount / basis) * 100) : undefined
  const image = item.images?.primary?.large?.url
  return {
    title,
    price: formatPrice(amount),
    oldPrice: discountPct ? formatPrice(basis!) : undefined,
    discountPct,
    buyUrl: `https://www.amazon.com.br/dp/${asin}?tag=${encodeURIComponent(partnerTag)}`,
    imageUrl: image ? upscaleAmazonImage(image) : undefined,
    marketplace: 'amazon',
  }
}

export class AmazonSource implements DealSource {
  readonly marketplace = 'amazon' as const
  private readonly http: HttpPost
  private readonly now: () => number
  private token: { value: string; expiresAt: number } | null = null

  constructor(private readonly opts: AmazonOptions) {
    this.http = opts.http ?? axiosPost
    this.now = opts.now ?? Date.now
  }

  async search(keywords: string[]): Promise<Deal[]> {
    const deals: Deal[] = []
    const seen = new Set<string>()
    let failures = 0
    for (const keyword of keywords) {
      try {
        const token = await this.accessToken()
        const res = await this.http<{ searchResult?: { items?: Item[] } }>(
          SEARCH_ENDPOINT,
          {
            keywords: keyword,
            itemCount: this.opts.itemsPerKeyword ?? 10,
            marketplace: MARKETPLACE,
            partnerTag: this.opts.partnerTag,
            resources: ['itemInfo.title', 'offersV2.listings.price', 'images.primary.large'],
          },
          { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'x-marketplace': MARKETPLACE }
        )
        for (const item of res.searchResult?.items ?? []) {
          const deal = mapAmazonItem(item, this.opts.partnerTag)
          if (deal && !seen.has(deal.buyUrl)) {
            seen.add(deal.buyUrl)
            deals.push(deal)
          }
        }
      } catch (err) {
        failures++
        if (failures === keywords.length) throw err
      }
    }
    return deals
  }

  private async accessToken(): Promise<string> {
    const now = this.now()
    if (this.token && now < this.token.expiresAt) return this.token.value
    const res = await this.http<{ access_token: string; expires_in: number }>(
      TOKEN_ENDPOINT,
      {
        grant_type: 'client_credentials',
        client_id: this.opts.credentialId,
        client_secret: this.opts.credentialSecret,
        scope: TOKEN_SCOPE,
      },
      { 'Content-Type': 'application/json' }
    )
    // 60s safety margin so a token about to expire is never used.
    this.token = { value: res.access_token, expiresAt: now + (res.expires_in - 60) * 1000 }
    return this.token.value
  }
}
