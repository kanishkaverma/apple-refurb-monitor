# Apple Refurbished Store Monitor

A serverless scraper that monitors Apple's Certified Refurbished store and sends Telegram notifications when specific products become available.

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![Puppeteer](https://img.shields.io/badge/Puppeteer-Browser%20Automation-40B5A4?logo=puppeteer&logoColor=white)
![Telegram](https://img.shields.io/badge/Telegram-Notifications-26A5E4?logo=telegram&logoColor=white)

## Features

- **Automated Monitoring** - Scrapes Apple's refurbished store on a schedule
- **Telegram Notifications** - Get instant alerts when your target product appears
- **Serverless** - Runs on Cloudflare Workers with Browser Rendering
- **Free Tier Friendly** - Designed to stay within Cloudflare's free limits
- **Customizable Filters** - Set your own product criteria (model, RAM, chip, etc.)

## How It Works

```
+------------------+      +-------------------+      +--------------+
|  Cron Trigger    | ---> | Cloudflare Worker | ---> |   Telegram   |
|  (Daily/Custom)  |      | + Browser Render  |      |   Bot API    |
+------------------+      +-------------------+      +--------------+
                                 |
                                 v
                          +-------------------+
                          |   Apple Refurb    |
                          |   Store (Scrape)  |
                          +-------------------+
```

1. Cloudflare Worker runs on a cron schedule
2. Uses Cloudflare Browser Rendering (headless Chrome) to scrape Apple's refurbished page
3. Compares products against your filter criteria
4. Sends Telegram notification if a matching product is found
5. Tracks seen products in KV storage to avoid duplicate notifications

## Quick Start

### Prerequisites

- [Cloudflare account](https://dash.cloudflare.com/sign-up)
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/)
- Telegram account

### 1. Clone and Install

```bash
git clone https://github.com/kanishkaverma/apple-refurb-monitor.git
cd apple-refurb-monitor/cloudflare/apple-refurb-worker
npm install
```

### 2. Create Telegram Bot

1. Message [@BotFather](https://t.me/BotFather) on Telegram
2. Send `/newbot` and follow prompts
3. Save the bot token

### 3. Get Your Chat ID

1. Message [@userinfobot](https://t.me/userinfobot) on Telegram
2. It will reply with your chat ID

### 4. Configure Cloudflare

```bash
# Create KV namespace
wrangler kv namespace create REFURB_KV

# Update wrangler.toml with the KV namespace ID from above

# Set secrets
wrangler secret put TELEGRAM_BOT_TOKEN
wrangler secret put TELEGRAM_CHAT_ID
```

### 5. Customize Product Filter

Edit `src/index.js` to match your desired product:

```javascript
const PRODUCT_FILTER = {
  nameContains: ['macbook pro', '32gb', 'm5'],
  // Add more criteria as needed:
  // nameRegex: /pattern/i,
  // maxPrice: 3000,
};
```

### 6. Deploy

```bash
wrangler deploy
```

## Configuration

### wrangler.toml

```toml
name = "apple-refurb-scraper"
main = "src/index.js"
compatibility_date = "2024-09-23"
compatibility_flags = ["nodejs_compat"]

# Cron schedule (default: daily at 9am PST / 5pm UTC)
[triggers]
crons = ["0 17 * * *"]

# KV namespace for state
[[kv_namespaces]]
binding = "REFURB_KV"
id = "your-kv-namespace-id"

# Browser Rendering
[browser]
binding = "BROWSER"
```

### Cron Examples

```toml
crons = ["0 17 * * *"]        # Daily at 9am PST
crons = ["0 */6 * * *"]       # Every 6 hours
crons = ["0 9,17 * * *"]      # Twice daily at 9am and 5pm UTC
crons = ["*/30 * * * *"]      # Every 30 minutes (uses more quota)
```

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| `/` | Help text |
| `/run` | Manually trigger a scrape |
| `/status` | Check last run time and stats |
| `/products` | View last scraped products |
| `/test` | Send test Telegram notification |

## Cost Considerations

Cloudflare Browser Rendering free tier includes **1,000 browser sessions/month**.

| Frequency | Sessions/Month | Within Free Tier |
|-----------|---------------|------------------|
| Daily | ~30 | Yes |
| Every 6 hours | ~120 | Yes |
| Hourly | ~720 | Yes |
| Every 30 min | ~1,440 | No |

## Local Development

For local testing with your own Chrome instance:

```bash
# Start Chrome with remote debugging
./start-chrome.sh  # or use browser-tools

# Run local scraper
node scraper.js mac --json
```

## Project Structure

```
apple-refurb-monitor/
├── cloudflare/
│   └── apple-refurb-worker/
│       ├── src/
│       │   └── index.js      # Main worker code
│       ├── wrangler.toml     # Cloudflare config
│       └── package.json
├── scraper.js                # Local CLI scraper
├── package.json
└── README.md
```

## License

MIT
