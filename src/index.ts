import 'dotenv/config'
import { ConfigError, loadConfig, loadNiches } from './config.js'
import { AmazonSource } from './adapters/amazon.js'
import { ShopeeSource } from './adapters/shopee.js'
import { MemorySeenStore, RedisSeenStore } from './adapters/stores.js'
import { ConsolePublisher, TelegramPublisher } from './adapters/telegram.js'
import { DealBot } from './scheduler.js'
import type { DealSource, Publisher, SeenStore } from './ports.js'

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run')
  const config = loadConfig()
  const niches = loadNiches(config.nichesFile)

  const sources: DealSource[] = []
  if (config.shopee) sources.push(new ShopeeSource(config.shopee))
  if (config.amazon) sources.push(new AmazonSource(config.amazon))
  if (!sources.length) throw new ConfigError('No deal source configured. Set the Shopee and/or Amazon credentials (see .env.example).')

  let publisher: Publisher
  if (dryRun) publisher = new ConsolePublisher()
  else if (config.telegram) publisher = new TelegramPublisher(config.telegram)
  else throw new ConfigError('TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required (or run with --dry-run).')

  let store: SeenStore
  if (config.redisUrl) store = RedisSeenStore.fromUrl(config.redisUrl)
  else {
    console.warn('[boot] REDIS_URL not set: dedupe is in memory and resets on restart. Use Redis in production.')
    store = new MemorySeenStore()
  }

  const bot = new DealBot({ config, niches, sources, store, publisher })
  console.log(`[boot] ${Object.keys(niches).length} niches, sources: ${sources.map((s) => s.marketplace).join(', ')}`)

  if (dryRun) {
    for (const source of sources) await bot.tick(source)
    if (store instanceof RedisSeenStore) await store.close()
    return
  }

  const stop = bot.start()
  const shutdown = async (signal: string) => {
    console.log(`[boot] ${signal} received, shutting down`)
    stop()
    if (store instanceof RedisSeenStore) await store.close()
    process.exit(0)
  }
  process.once('SIGINT', () => void shutdown('SIGINT'))
  process.once('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch((err) => {
  console.error(err instanceof ConfigError ? `[config] ${err.message}` : err)
  process.exit(1)
})
