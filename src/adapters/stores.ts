import crypto from 'node:crypto'
import { Redis } from 'ioredis'
import type { SeenStore } from '../ports.js'

const hash = (s: string) => crypto.createHash('sha1').update(s).digest('hex')
const RECENT_KEY = 'deals:recent-titles'

/** Production store. Keys expire on their own, so Redis never grows unbounded. */
export class RedisSeenStore implements SeenStore {
  constructor(private readonly redis: Redis) {}

  static fromUrl(url: string): RedisSeenStore {
    const client = new Redis(url, { maxRetriesPerRequest: 1 })
    client.on('error', (err: Error) => console.error('[redis] connection error:', err.message))
    return new RedisSeenStore(client)
  }

  async hasUrl(url: string): Promise<boolean> {
    return (await this.redis.exists(`deals:url:${hash(url)}`)) === 1
  }

  async markUrl(url: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(`deals:url:${hash(url)}`, '1', 'EX', ttlSeconds)
  }

  async hasTitle(titleKey: string): Promise<boolean> {
    return (await this.redis.exists(`deals:title:${hash(titleKey)}`)) === 1
  }

  async markTitle(titleKey: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(`deals:title:${hash(titleKey)}`, '1', 'EX', ttlSeconds)
  }

  async recentTitles(limit: number): Promise<string[]> {
    return this.redis.lrange(RECENT_KEY, 0, limit - 1)
  }

  async pushRecentTitle(title: string, maxItems: number): Promise<void> {
    await this.redis.multi().lpush(RECENT_KEY, title).ltrim(RECENT_KEY, 0, maxItems - 1).exec()
  }

  async close(): Promise<void> {
    await this.redis.quit()
  }
}

/**
 * In-memory store for tests and local runs. Without Redis, dedupe resets on every
 * restart — fine for trying the bot out, not for production.
 */
export class MemorySeenStore implements SeenStore {
  private readonly keys = new Map<string, number>()
  private readonly recent: string[] = []

  constructor(private readonly now: () => number = Date.now) {}

  private has(key: string): boolean {
    const exp = this.keys.get(key)
    if (exp === undefined) return false
    if (exp <= this.now()) {
      this.keys.delete(key)
      return false
    }
    return true
  }

  async hasUrl(url: string) { return this.has(`url:${url}`) }
  async markUrl(url: string, ttl: number) { this.keys.set(`url:${url}`, this.now() + ttl * 1000) }
  async hasTitle(key: string) { return this.has(`title:${key}`) }
  async markTitle(key: string, ttl: number) { this.keys.set(`title:${key}`, this.now() + ttl * 1000) }
  async recentTitles(limit: number) { return this.recent.slice(0, limit) }
  async pushRecentTitle(title: string, maxItems: number) {
    this.recent.unshift(title)
    this.recent.length = Math.min(this.recent.length, maxItems)
  }
}
