# Apple Refurbished Scraper - Setup Guide

## 1. Create a Telegram Bot

1. Open Telegram and search for `@BotFather`
2. Send `/newbot` and follow the prompts
3. Save the **bot token** (looks like `123456789:ABCdefGHIjklMNOpqrsTUVwxyz`)

## 2. Get Your Chat ID

1. Start a chat with your new bot (send it any message)
2. Visit: `https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates`
3. Find your `chat.id` in the response (a number like `123456789`)

Or use this quick method:
1. Search for `@userinfobot` on Telegram
2. Start it and it will show your ID

## 3. Set Secrets in Cloudflare

```bash
cd ~/Downloads/apple-refurb-scraper/cloudflare/apple-refurb-worker

# Set your Telegram bot token
wrangler secret put TELEGRAM_BOT_TOKEN
# Paste your token when prompted

# Set your Telegram chat ID
wrangler secret put TELEGRAM_CHAT_ID
# Paste your chat ID when prompted
```

## 4. Deploy the Worker

```bash
wrangler deploy
```

## 5. Test It

```bash
# Check status
curl https://apple-refurb-scraper.<your-subdomain>.workers.dev/status

# Manually trigger a scrape
curl https://apple-refurb-scraper.<your-subdomain>.workers.dev/run

# View products
curl https://apple-refurb-scraper.<your-subdomain>.workers.dev/products
curl https://apple-refurb-scraper.<your-subdomain>.workers.dev/products?category=mac
```

## Cost Limits

This worker is configured to stay within Cloudflare's **free tier**:
- 100,000 requests/day (we use ~288/day with 5-min intervals)
- 10ms CPU time per request
- KV: 100,000 reads/day, 1,000 writes/day

The cron runs every 5 minutes = 288 times/day, well under limits.

To set spending alerts in Cloudflare:
1. Go to https://dash.cloudflare.com
2. Click your account → Billing → Notifications
3. Set up usage alerts

## Customizing

Edit `wrangler.toml` to change:
- `CATEGORIES` - which product categories to monitor
- `crons` - how often to check (default: every 5 minutes)

Categories available: `mac`, `ipad`, `iphone`, `watch`, `airpods`, `appletv`, `homepod`, `accessories`
