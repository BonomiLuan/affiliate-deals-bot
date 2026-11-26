import { describe, expect, it } from 'vitest'
import { AmazonSource, mapAmazonItem, upscaleAmazonImage } from '../../src/adapters/amazon.js'
import type { HttpPost } from '../../src/adapters/http.js'

const item = (asin = 'B0ABCDEFGH', amount = 150, basis?: number) => ({
  asin,
  itemInfo: { title: { displayValue: ' Echo Dot 5ª geração ' } },
  offersV2: { listings: [{ price: { money: { amount }, savingBasis: basis ? { money: { amount: basis } } : undefined } }] },
  images: { primary: { large: { url: 'https://m.media-amazon.com/images/I/71abc+XYZ._AC_SL500_.jpg' } } },
})

describe('upscaleAmazonImage', () => {
  it('swaps the size suffix for the 1500px version', () => {
    expect(upscaleAmazonImage('https://m.media-amazon.com/images/I/71abc+XYZ._AC_SL500_.jpg')).toBe(
      'https://m.media-amazon.com/images/I/71abc+XYZ._SL1500_.jpg'
    )
  })

  it('leaves unknown URLs alone', () => {
    expect(upscaleAmazonImage('https://example.com/a.png')).toBe('https://example.com/a.png')
  })
})

describe('mapAmazonItem', () => {
  it('computes the discount from the saving basis and builds a tagged link', () => {
    expect(mapAmazonItem(item('B0ABCDEFGH', 150, 200), 'my-tag-20')).toMatchObject({
      title: 'Echo Dot 5ª geração',
      price: 'R$150,00',
      oldPrice: 'R$200,00',
      discountPct: 25,
      buyUrl: 'https://www.amazon.com.br/dp/B0ABCDEFGH?tag=my-tag-20',
      marketplace: 'amazon',
    })
  })

  it('has no discount when there is no saving basis', () => {
    const d = mapAmazonItem(item(), 'tag')!
    expect(d.discountPct).toBeUndefined()
    expect(d.oldPrice).toBeUndefined()
  })

  it('rejects items without price, title or a valid ASIN', () => {
    expect(mapAmazonItem({ ...item(), offersV2: {} }, 'tag')).toBeNull()
    expect(mapAmazonItem({ ...item(), itemInfo: {} }, 'tag')).toBeNull()
    expect(mapAmazonItem(item('../../evil'), 'tag')).toBeNull()
  })
})

describe('AmazonSource', () => {
  function fakeHttp(searchResult: unknown | Error) {
    const urls: string[] = []
    const http: HttpPost = async <T>(url: string) => {
      urls.push(url)
      if (url.includes('/auth/o2/token')) return { access_token: 'tok', expires_in: 3600 } as T
      if (searchResult instanceof Error) throw searchResult
      return searchResult as T
    }
    return { http, urls }
  }

  const opts = { credentialId: 'id', credentialSecret: 's', partnerTag: 'tag-20' }

  it('caches the OAuth token across keywords', async () => {
    const { http, urls } = fakeHttp({ searchResult: { items: [item()] } })
    const deals = await new AmazonSource({ ...opts, http }).search(['echo', 'alexa'])
    expect(urls.filter((u) => u.includes('token'))).toHaveLength(1)
    expect(deals).toHaveLength(1) // same ASIN twice → deduped
  })

  it('refreshes the token once it is about to expire', async () => {
    let now = 0
    const { http, urls } = fakeHttp({ searchResult: { items: [] } })
    const src = new AmazonSource({ ...opts, http, now: () => now })
    await src.search(['a'])
    now = 3600 * 1000
    await src.search(['a'])
    expect(urls.filter((u) => u.includes('token'))).toHaveLength(2)
  })

  it('throws when every keyword fails', async () => {
    const { http } = fakeHttp(new Error('AssociateNotEligible'))
    await expect(new AmazonSource({ ...opts, http }).search(['a'])).rejects.toThrow('AssociateNotEligible')
  })
})
