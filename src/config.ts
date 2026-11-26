import { readFileSync } from 'node:fs'
import type { Marketplace, Niche, NicheFile } from './domain/types.js'

export type SourceSchedule = {
  enabled: boolean
  intervalMinutes: number
  maxPerCycle: number
}

export type Config = {
  timeZone: string
  operatingHours: { start: number; end: number }
  minDiscountPct: number
  keywordsPerCycle: number
  communityUrl?: string
  consumables: string[]
  nichesFile: string
  redisUrl?: string
  telegram?: { botToken: string; chatId: string; adminChatId?: string }
  shopee?: { appId: string; secret: string; minCommissionPct: number; minRating: number; minSales: number }
  amazon?: { credentialId: string; credentialSecret: string; partnerTag: string }
  schedule: Record<Marketplace, SourceSchedule>
}

type Env = Record<string, string | undefined>

export class ConfigError extends Error {}

function int(env: Env, key: string, fallback: number, min: number, max: number): number {
  const raw = env[key]
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min || n > max) throw new ConfigError(`${key} must be an integer between ${min} and ${max} (got "${raw}")`)
  return n
}

function num(env: Env, key: string, fallback: number, min: number, max: number): number {
  const raw = env[key]
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || n < min || n > max) throw new ConfigError(`${key} must be a number between ${min} and ${max} (got "${raw}")`)
  return n
}

function list(env: Env, key: string): string[] {
  return (env[key] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
}

/** Reads and validates the environment. Throws ConfigError with a readable message. */
export function loadConfig(env: Env = process.env): Config {
  const hasShopee = Boolean(env.SHOPEE_APP_ID && env.SHOPEE_SECRET)
  const hasAmazon = Boolean(env.AMAZON_CREDENTIAL_ID && env.AMAZON_CREDENTIAL_SECRET && env.AMAZON_PARTNER_TAG)
  const start = int(env, 'OPERATING_HOURS_START', 7, 0, 23)
  const end = int(env, 'OPERATING_HOURS_END', 23, 1, 24)
  if (end <= start) throw new ConfigError('OPERATING_HOURS_END must be after OPERATING_HOURS_START')

  const timeZone = env.TIMEZONE || 'America/Sao_Paulo'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
  } catch {
    throw new ConfigError(`TIMEZONE "${timeZone}" is not a valid IANA timezone`)
  }

  return {
    timeZone,
    operatingHours: { start, end },
    minDiscountPct: int(env, 'MIN_DISCOUNT_PERCENT', 10, 0, 99),
    keywordsPerCycle: int(env, 'KEYWORDS_PER_CYCLE', 3, 1, 50),
    communityUrl: env.COMMUNITY_URL || undefined,
    consumables: list(env, 'CONSUMABLE_TERMS'),
    nichesFile: env.NICHES_FILE || 'keywords.example.json',
    redisUrl: env.REDIS_URL || undefined,
    telegram: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID
      ? { botToken: env.TELEGRAM_BOT_TOKEN, chatId: env.TELEGRAM_CHAT_ID, adminChatId: env.TELEGRAM_ADMIN_CHAT_ID || undefined }
      : undefined,
    shopee: hasShopee
      ? {
          appId: env.SHOPEE_APP_ID!,
          secret: env.SHOPEE_SECRET!,
          minCommissionPct: num(env, 'SHOPEE_MIN_COMMISSION_PERCENT', 5, 0, 100),
          minRating: num(env, 'SHOPEE_MIN_RATING', 4.5, 0, 5),
          minSales: int(env, 'SHOPEE_MIN_SALES', 50, 0, 1_000_000),
        }
      : undefined,
    amazon: hasAmazon
      ? { credentialId: env.AMAZON_CREDENTIAL_ID!, credentialSecret: env.AMAZON_CREDENTIAL_SECRET!, partnerTag: env.AMAZON_PARTNER_TAG! }
      : undefined,
    schedule: {
      shopee: {
        enabled: hasShopee && env.SHOPEE_ENABLED !== 'false',
        intervalMinutes: int(env, 'SHOPEE_INTERVAL_MINUTES', 30, 1, 1440),
        maxPerCycle: int(env, 'SHOPEE_MAX_PER_CYCLE', 2, 1, 50),
      },
      amazon: {
        enabled: hasAmazon && env.AMAZON_ENABLED !== 'false',
        intervalMinutes: int(env, 'AMAZON_INTERVAL_MINUTES', 60, 1, 1440),
        maxPerCycle: int(env, 'AMAZON_MAX_PER_CYCLE', 2, 1, 50),
      },
    },
  }
}

/** Validates the niche file shape so a typo fails at boot, not at 3 a.m. in a cron. */
export function parseNicheFile(raw: string, source = 'niche file'): Record<string, Niche> {
  let data: NicheFile
  try {
    data = JSON.parse(raw) as NicheFile
  } catch (err) {
    throw new ConfigError(`${source}: invalid JSON (${(err as Error).message})`)
  }
  if (!data || typeof data.niches !== 'object' || Array.isArray(data.niches)) {
    throw new ConfigError(`${source}: expected an object with a "niches" key`)
  }
  const entries = Object.entries(data.niches)
  if (!entries.length) throw new ConfigError(`${source}: no niches defined`)
  for (const [key, niche] of entries) {
    if (!Array.isArray(niche.keywords) || !niche.keywords.length || niche.keywords.some((k) => typeof k !== 'string' || !k.trim())) {
      throw new ConfigError(`${source}: niche "${key}" needs a non-empty "keywords" array of strings`)
    }
    if (typeof niche.emoji !== 'string' || !niche.emoji) throw new ConfigError(`${source}: niche "${key}" needs an "emoji"`)
    if (niche.weight !== undefined && !(niche.weight >= 0)) throw new ConfigError(`${source}: niche "${key}" has an invalid weight`)
    for (const s of niche.seasonal ?? []) {
      if (!s.months?.length || s.months.some((m) => !Number.isInteger(m) || m < 1 || m > 12)) {
        throw new ConfigError(`${source}: niche "${key}" has seasonal months outside 1–12`)
      }
    }
  }
  return data.niches
}

export function loadNiches(path: string): Record<string, Niche> {
  return parseNicheFile(readFileSync(path, 'utf8'), path)
}
