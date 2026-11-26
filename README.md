# affiliate-deals-bot

[![CI](https://github.com/BonomiLuan/affiliate-deals-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/BonomiLuan/affiliate-deals-bot/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

**A curated affiliate deal bot.** It finds discounted products through official marketplace APIs (Shopee and Amazon Brazil), throws away the noise, never posts the same product twice, and publishes the best deals to a Telegram channel on a schedule.

> This is the open-source core of a bot I run in production. The production version has more sources, an editorial calendar and niche-specific rules; this repo keeps the engine and leaves the business-specific parts out.

---

## Why it exists

Searching marketplace APIs for deals is easy. Posting deals people actually want is not:

| Problem seen in production | How the bot handles it |
|---|---|
| Search is ranked by popularity, not relevance: a search for *wireless earbuds* returns phone cases | **Relevance filter**: each niche defines `requireAny` (product type), `requireBrand` and `exclude` lists, matched on normalized text with word boundaries and plural handling |
| The biggest discount is usually a fake one: an inflated "from" price on a no-name product | **Score** = `min(discount, 40%) × log10(sales + 10)`, with a small bonus for official stores |
| The same product shows up from 5 sellers, in 127V and 220V, and on both marketplaces | **3-layer dedupe**: exact URL, voltage-free title and fuzzy "same product" matching (Jaccard + containment) |
| Listings that look like deals but aren't: wholesale lots, "kit with up to 100 pieces" priced as 1 piece, spare parts | **Curation rules** plus a per-niche `minPrice` floor |
| Recommendation engines sometimes leak adult products into any search | **Content safety filter** applied to every deal before anything else |
| A source can die silently (expired credentials, API change) | **Health tracker**: alerts after N empty or failed cycles, with throttling and automatic re-arming |

---

## Architecture

```
                ┌──────────────────────── pipeline (one niche, one marketplace) ─────────────────────────┐
 node-cron ──▶  │ search → safety → relevance → curation → price/discount floor → dedupe → score → top N │ ──▶ Publisher
 (per source,   └───────▲──────────────────────────────────────────────────────────────▲─────────────────┘    (Telegram)
  operating             │ DealSource port                                              │ SeenStore port
  hours, TZ)       Shopee · Amazon                                                Redis · in-memory
```

- **`src/domain/`**: pure functions with no I/O (relevance, curation, score, similarity, formatting, health). Most of the logic, and most of the tests, live here.
- **`src/ports.ts`**: three interfaces, `DealSource`, `Publisher` and `SeenStore`. Adding a marketplace or a channel means implementing one of them.
- **`src/adapters/`**: Shopee (signed GraphQL), Amazon Creators API (OAuth2 with token caching), Telegram, Redis.
- **`src/pipeline.ts`**: one cycle, end to end, with every rejection counted by reason, so a log line tells you *why* nothing was posted.
- **`src/scheduler.ts`**: one cron per source, operating hours in the audience's timezone, weighted niche rotation, and no overlapping cycles.

Everything business-specific (niches, keywords, brands, exclusions, seasonality) lives in a JSON file, not in code. See [`keywords.example.json`](keywords.example.json).

---

## Testing approach

```
npm test               # 124 tests
npm run test:coverage  # ~96% line coverage
```

- **No network in tests.** Adapters take an injectable `HttpPost` function, so every test uses fakes instead of module mocks or live APIs.
- **Tests come from production incidents.** Many cases are real titles that once got through ("Canal de calha" must not trip the adult filter; a 127V and a 220V listing are the same product; *"kit até 100 peças"* is a price trap).
- **The tests cover failure paths, not only the happy path.** If one keyword fails, the cycle continues; if all of them fail, the source reports an outage. A publish that fails is not marked as seen. A broken alert channel does not break the cycle. A slow cycle does not overlap with the next one.
- **Security:** keywords are serialized into GraphQL with `JSON.stringify` (a test covers injection attempts), and ASINs are validated before building URLs.
- **Fail fast on config.** Environment variables and the niche file are validated at boot with readable errors, instead of failing at 3 a.m. inside a cron.

CI runs lint, typecheck and tests with coverage on every push.

---

## Quick start

```bash
git clone https://github.com/BonomiLuan/affiliate-deals-bot.git
cd affiliate-deals-bot
npm install
cp .env.example .env    # add at least one source's credentials

npm run dry-run         # runs one cycle per source and prints the posts instead of sending them
npm run dev             # runs on schedule and posts to Telegram
```

Docker:

```bash
docker build -t affiliate-deals-bot .
docker run --env-file .env affiliate-deals-bot
```

You will need:
- a [Shopee Affiliate](https://affiliate.shopee.com.br/open_api) app and/or an [Amazon Associates](https://associados.amazon.com.br/) account with Creators API access;
- a Telegram bot from [@BotFather](https://t.me/BotFather), added as admin to your channel;
- Redis in production (without it, dedupe resets on every restart).

### Defining niches

```jsonc
"fones": {
  "emoji": "🎧",
  "weight": 3,                                // picked 3x more often than weight-1 niches
  "keywords": ["fone bluetooth", "headset gamer"],
  "requireAny": ["fone", "headset"],          // must be this type of product…
  "requireBrand": ["jbl", "sony", "edifier"], // …from a brand people recognize
  "exclude": ["capa", "case", "pelicula"],    // accessories are not the product
  "minPrice": 40,                             // catches spare parts
  "amazon": { "keywords": ["fone sony"] },    // per-marketplace overrides
  "seasonal": [{ "months": [11, 12], "keywords": ["presente"] }]
}
```

---

## Responsible use

- Posts end with `#Anúncio` and a price disclaimer, because affiliate content must be identified as advertising.
- Only official APIs are used. There is no scraping, and nothing in this repo automates personal messaging accounts.
- Respect each program's terms (Shopee Affiliate, Amazon Associates, Telegram) and your audience: the defaults post a few deals per hour, during waking hours only.

---

## Author

**Luan Bonomi** · Senior QA Engineer · [LinkedIn](https://www.linkedin.com/in/luanbonomi) · [GitHub](https://github.com/BonomiLuan)

MIT License.
