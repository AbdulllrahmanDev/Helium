# Helium Official Telegram Bot Relay (Cloudflare Worker)

Deploy this lightweight Worker once so any Helium Desktop user can link their Telegram account to your single official `@HeliumDesktopBot` using a 6-character pairing code (`ZN-XXXXXX`).

## Setup (2 minutes)
1. Create a KV namespace:
   ```bash
   npx wrangler kv namespace create HELIUM_TG_KV
   ```
   Copy the returned `id` into `wrangler.toml`.
2. Set your bot token secret:
   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   ```
3. Deploy:
   ```bash
   npx wrangler deploy
   ```
4. Register the Telegram webhook (replace `<WORKER_URL>` and `<BOT_TOKEN>`):
   ```bash
   curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=<WORKER_URL>/telegram/webhook"
   ```
5. Paste `<WORKER_URL>` and your bot `@username` into **Helium → Settings → Automations → Telegram**.
