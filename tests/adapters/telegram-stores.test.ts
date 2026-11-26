import { describe, expect, it } from 'vitest'
import type { HttpPost } from '../../src/adapters/http.js'
import { MemorySeenStore } from '../../src/adapters/stores.js'
import { CAPTION_LIMIT, TelegramPublisher } from '../../src/adapters/telegram.js'
import { deal } from '../helpers.js'

function fakeTelegram(fail: (method: string, body: Record<string, unknown>) => boolean = () => false) {
  const calls: { method: string; body: Record<string, unknown> }[] = []
  const http: HttpPost = async <T>(url: string, body: unknown) => {
    const method = url.split('/').pop()!
    calls.push({ method, body: body as Record<string, unknown> })
    return (fail(method, body as Record<string, unknown>) ? { ok: false, description: 'Bad Request' } : { ok: true }) as T
  }
  return { http, calls }
}

const opts = { botToken: 'T', chatId: '@deals' }

describe('TelegramPublisher', () => {
  it('sends a photo with the message as caption', async () => {
    const { http, calls } = fakeTelegram()
    await new TelegramPublisher({ ...opts, http }).publish(deal(), 'hello')
    expect(calls).toEqual([{ method: 'sendPhoto', body: expect.objectContaining({ caption: 'hello', chat_id: '@deals' }) }])
  })

  it('falls back to text when the photo is rejected', async () => {
    const { http, calls } = fakeTelegram((m) => m === 'sendPhoto')
    await new TelegramPublisher({ ...opts, http }).publish(deal(), 'hello')
    expect(calls.map((c) => c.method)).toEqual(['sendPhoto', 'sendMessage'])
  })

  it('sends text directly when the message is too long for a caption', async () => {
    const { http, calls } = fakeTelegram()
    await new TelegramPublisher({ ...opts, http }).publish(deal(), 'x'.repeat(CAPTION_LIMIT + 1))
    expect(calls.map((c) => c.method)).toEqual(['sendMessage'])
  })

  it('resends without Markdown when the formatted text is rejected', async () => {
    const { http, calls } = fakeTelegram((m, body) => m === 'sendMessage' && body.parse_mode === 'Markdown')
    await new TelegramPublisher({ ...opts, http }).publish(deal({ imageUrl: undefined }), 'price *broken')
    expect(calls).toHaveLength(2)
    expect(calls[1].body.parse_mode).toBeUndefined()
  })

  it('throws when Telegram rejects everything, so the deal is not marked as seen', async () => {
    const { http } = fakeTelegram(() => true)
    await expect(new TelegramPublisher({ ...opts, http }).publish(deal(), 'x')).rejects.toThrow('Bad Request')
  })

  it('sends alerts only when an admin chat is configured', async () => {
    const a = fakeTelegram()
    await new TelegramPublisher({ ...opts, http: a.http }).alert('down')
    expect(a.calls).toHaveLength(0)

    const b = fakeTelegram()
    await new TelegramPublisher({ ...opts, adminChatId: '42', http: b.http }).alert('down')
    expect(b.calls[0].body).toMatchObject({ chat_id: '42', text: 'down' })
  })
})

describe('MemorySeenStore', () => {
  it('expires keys after their TTL', async () => {
    let now = 0
    const store = new MemorySeenStore(() => now)
    await store.markUrl('u', 10)
    await store.markTitle('t', 10)
    expect(await store.hasUrl('u')).toBe(true)
    expect(await store.hasTitle('t')).toBe(true)
    now = 10_000
    expect(await store.hasUrl('u')).toBe(false)
    expect(await store.hasTitle('t')).toBe(false)
  })

  it('keeps the most recent titles first, bounded', async () => {
    const store = new MemorySeenStore()
    for (const t of ['a', 'b', 'c']) await store.pushRecentTitle(t, 2)
    expect(await store.recentTitles(10)).toEqual(['c', 'b'])
  })
})
