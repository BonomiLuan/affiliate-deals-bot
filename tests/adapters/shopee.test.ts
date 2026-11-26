import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildAuthHeader, buildSearchQuery, mapShopeeNode, ShopeeSource, shopTierOf, type ShopeeNode } from '../../src/adapters/shopee.js'
import type { HttpPost } from '../../src/adapters/http.js'

const node = (overrides: Partial<ShopeeNode> = {}): ShopeeNode => ({
  productName: '  Fone Bluetooth QCY T13  ',
  price: '89.9',
  priceMin: '79.9',
  priceDiscountRate: 40,
  commissionRate: '0.08',
  imageUrl: 'https://img/x.jpg',
  offerLink: `https://s.shopee.com.br/${Math.random().toString(36).slice(2)}`,
  sales: 5000,
  ratingStar: '4.8',
  shopType: [2],
  ...overrides,
})

const options = { appId: 'app', secret: 'sec', minCommissionPct: 5, minRating: 4.5, minSales: 50 }

function fakeHttp(byKeyword: Record<string, ShopeeNode[] | Error>) {
  const calls: { body: string; headers: Record<string, string> }[] = []
  const http: HttpPost = async <T>(_url: string, body: unknown, headers: Record<string, string>) => {
    calls.push({ body: body as string, headers })
    const query = JSON.parse(body as string).query as string
    const keyword = Object.keys(byKeyword).find((k) => query.includes(JSON.stringify(k)))!
    const result = byKeyword[keyword]
    if (result instanceof Error) throw result
    return { data: { productOfferV2: { nodes: result } } } as T
  }
  return { http, calls }
}

describe('buildAuthHeader', () => {
  it('signs appId + timestamp + payload + secret with SHA256', () => {
    const expected = crypto.createHash('sha256').update('app1700000000{"q":1}sec').digest('hex')
    expect(buildAuthHeader('app', 'sec', '{"q":1}', 1700000000)).toBe(
      `SHA256 Credential=app, Timestamp=1700000000, Signature=${expected}`
    )
  })
})

describe('buildSearchQuery', () => {
  it('escapes the keyword so it cannot break out of the GraphQL string', () => {
    const q = buildSearchQuery('fone") { hack } #', 50)
    expect(q).toContain('keyword: "fone\\") { hack } #"')
  })

  it('clamps the limit to the API range', () => {
    expect(buildSearchQuery('x', 500)).toContain('limit: 50')
    expect(buildSearchQuery('x', 0)).toContain('limit: 1')
  })
})

describe('mapShopeeNode', () => {
  it('maps prices, discount and metadata', () => {
    const d = mapShopeeNode(node({ price: '100', priceMin: '79.9', priceDiscountRate: 50 }))
    expect(d).toMatchObject({
      title: 'Fone Bluetooth QCY T13',
      price: 'R$100,00',
      oldPrice: 'R$200,00',
      discountPct: 50,
      pixPrice: 'R$79,90',
      rating: 4.8,
      shopTier: 'star',
      marketplace: 'shopee',
    })
  })

  it('omits the cheaper price when it is not cheaper', () => {
    expect(mapShopeeNode(node({ price: '50', priceMin: '50' })).pixPrice).toBeUndefined()
  })

  it('omits old price and discount when there is no discount', () => {
    const d = mapShopeeNode(node({ priceDiscountRate: 0 }))
    expect(d.oldPrice).toBeUndefined()
    expect(d.discountPct).toBeUndefined()
  })
})

describe('shopTierOf', () => {
  it('picks the best badge', () => {
    expect(shopTierOf([2, 1])).toBe('mall')
    expect(shopTierOf([4])).toBe('starPlus')
    expect(shopTierOf([])).toBeUndefined()
    expect(shopTierOf([9])).toBeUndefined()
  })
})

describe('ShopeeSource', () => {
  it('applies the hard filters: discount, commission, rating, sales', () => {
    const src = new ShopeeSource(options)
    expect(src.accepts(node())).toBe(true)
    expect(src.accepts(node({ priceDiscountRate: 0 }))).toBe(false)
    expect(src.accepts(node({ commissionRate: '0.01' }))).toBe(false)
    expect(src.accepts(node({ ratingStar: '3.9' }))).toBe(false)
    expect(src.accepts(node({ sales: 10 }))).toBe(false)
  })

  it('treats missing rating and sales as unknown, not bad', () => {
    expect(new ShopeeSource(options).accepts(node({ ratingStar: undefined, sales: undefined }))).toBe(true)
  })

  it('searches every keyword, dedupes by link and signs each request', async () => {
    const shared = node()
    const { http, calls } = fakeHttp({ a: [shared, node()], b: [shared, node({ priceDiscountRate: 0 })] })
    const deals = await new ShopeeSource({ ...options, http, now: () => 1_700_000_000_000 }).search(['a', 'b'])
    expect(deals).toHaveLength(2)
    expect(calls).toHaveLength(2)
    expect(calls[0].headers.Authorization).toMatch(/^SHA256 Credential=app, Timestamp=1700000000, Signature=[0-9a-f]{64}$/)
  })

  it('survives a failing keyword', async () => {
    const { http } = fakeHttp({ a: new Error('rate limited'), b: [node()] })
    expect(await new ShopeeSource({ ...options, http }).search(['a', 'b'])).toHaveLength(1)
  })

  it('throws when every keyword fails, so the health tracker sees the outage', async () => {
    const { http } = fakeHttp({ a: new Error('401'), b: new Error('401') })
    await expect(new ShopeeSource({ ...options, http }).search(['a', 'b'])).rejects.toThrow('401')
  })

  it('surfaces GraphQL errors', async () => {
    const http: HttpPost = async <T>() => ({ errors: [{ message: 'invalid signature' }] }) as T
    await expect(new ShopeeSource({ ...options, http }).search(['a'])).rejects.toThrow('invalid signature')
  })
})
