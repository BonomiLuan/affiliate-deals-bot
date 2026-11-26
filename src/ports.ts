import type { Deal, Marketplace } from './domain/types.js'

/** Where deals come from. One implementation per marketplace API. */
export interface DealSource {
  readonly marketplace: Marketplace
  search(keywords: string[]): Promise<Deal[]>
}

/** Where deals go. Telegram ships with the project; add your own channel here. */
export interface Publisher {
  publish(deal: Deal, message: string): Promise<void>
  /** Operational alerts (degraded source, etc.). Optional. */
  alert?(text: string): Promise<void>
}

/** Dedupe memory. Redis in production, in-memory for tests and local runs. */
export interface SeenStore {
  hasUrl(url: string): Promise<boolean>
  markUrl(url: string, ttlSeconds: number): Promise<void>
  hasTitle(titleKey: string): Promise<boolean>
  markTitle(titleKey: string, ttlSeconds: number): Promise<void>
  /** Most recent posted titles, newest first — used for fuzzy "same product" checks. */
  recentTitles(limit: number): Promise<string[]>
  pushRecentTitle(title: string, maxItems: number): Promise<void>
}

export interface Logger {
  info(msg: string): void
  warn(msg: string): void
  error(msg: string): void
}

export const consoleLogger: Logger = {
  info: (m) => console.log(m),
  warn: (m) => console.warn(m),
  error: (m) => console.error(m),
}
