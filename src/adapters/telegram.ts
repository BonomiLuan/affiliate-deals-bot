// Telegram Bot API publisher. Docs: https://core.telegram.org/bots/api

import type { Deal } from '../domain/types.js'
import type { Publisher } from '../ports.js'
import { axiosPost, type HttpPost } from './http.js'

/** Telegram limits photo captions to 1024 characters. */
export const CAPTION_LIMIT = 1024

export type TelegramOptions = {
  botToken: string
  chatId: string
  /** Where operational alerts go. Defaults to nowhere (alerts are only logged). */
  adminChatId?: string
  http?: HttpPost
}

export class TelegramPublisher implements Publisher {
  private readonly http: HttpPost

  constructor(private readonly opts: TelegramOptions) {
    this.http = opts.http ?? axiosPost
  }

  async publish(deal: Deal, message: string): Promise<void> {
    if (deal.imageUrl && message.length <= CAPTION_LIMIT) {
      try {
        await this.call('sendPhoto', { chat_id: this.opts.chatId, photo: deal.imageUrl, caption: message, parse_mode: 'Markdown' })
        return
      } catch {
        // Broken image URL or Markdown the API rejected — fall through to plain text.
      }
    }
    await this.sendText(this.opts.chatId, message)
  }

  async alert(text: string): Promise<void> {
    if (!this.opts.adminChatId) return
    await this.call('sendMessage', { chat_id: this.opts.adminChatId, text })
  }

  /**
   * Product titles sometimes contain characters that break Markdown ("*", "_"). If the
   * API rejects the formatted text, it is resent without formatting rather than lost.
   */
  private async sendText(chatId: string, text: string): Promise<void> {
    try {
      await this.call('sendMessage', { chat_id: chatId, text, parse_mode: 'Markdown' })
    } catch {
      await this.call('sendMessage', { chat_id: chatId, text })
    }
  }

  private async call(method: string, body: Record<string, unknown>): Promise<void> {
    const res = await this.http<{ ok: boolean; description?: string }>(
      `https://api.telegram.org/bot${this.opts.botToken}/${method}`,
      body,
      { 'Content-Type': 'application/json' }
    )
    if (!res.ok) throw new Error(`Telegram ${method}: ${res.description ?? 'unknown error'}`)
  }
}

/** Prints instead of posting — used by `npm run dry-run`. */
export class ConsolePublisher implements Publisher {
  async publish(_deal: Deal, message: string): Promise<void> {
    console.log(`\n${'─'.repeat(60)}\n${message}\n${'─'.repeat(60)}`)
  }

  async alert(text: string): Promise<void> {
    console.warn(`[alert] ${text}`)
  }
}
