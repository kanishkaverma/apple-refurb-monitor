/**
 * Apple Refurbished Store Scraper - Cloudflare Worker
 * 
 * Uses Cloudflare Browser Rendering to scrape Apple's refurbished store
 * and sends Telegram notifications when M4/M5 MacBook Pro 32GB becomes available.
 */

import puppeteer from '@cloudflare/puppeteer';

// Product filter - only notify for these
const PRODUCT_FILTER = {
  nameContains: ['macbook pro', '32gb', 'm5'],
};

const CHECK_URL = 'https://www.apple.com/shop/refurbished/mac';

function matchesFilter(product) {
  const name = product.name.toLowerCase();
  
  for (const term of PRODUCT_FILTER.nameContains) {
    if (!name.includes(term.toLowerCase())) return false;
  }
  
  if (PRODUCT_FILTER.nameRegex && !PRODUCT_FILTER.nameRegex.test(product.name)) {
    return false;
  }
  
  return true;
}

async function scrapeProducts(browser) {
  const page = await browser.newPage();
  
  await page.goto(CHECK_URL, { waitUntil: 'networkidle0', timeout: 30000 });
  
  // Wait for products
  await page.waitForSelector('li.rf-refurb-producttile', { timeout: 15000 });
  
  // Scroll to load all
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await new Promise(r => setTimeout(r, 1000));
  
  const products = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('li.rf-refurb-producttile')).map(tile => {
      const link = tile.querySelector('a.rf-refurb-producttile-link');
      const name = link?.textContent?.trim();
      const partNumber = link?.getAttribute('data-part-number');
      
      const priceSpans = tile.querySelectorAll('span.rf-refurb-producttile-currentprice');
      const priceText = priceSpans[priceSpans.length - 1]?.textContent?.replace('Now', '').trim();
      const price = priceText ? parseFloat(priceText.replace(/[$,]/g, '')) : null;
      
      const originalText = tile.querySelector('.rf-refurb-price-previousprice')?.textContent?.replace('Was', '').trim();
      const originalPrice = originalText ? parseFloat(originalText.replace(/[$,]/g, '')) : null;
      
      return {
        partNumber,
        name,
        price,
        originalPrice,
        savings: originalPrice && price ? originalPrice - price : null,
        savingsPercent: originalPrice && price ? Math.round((1 - price / originalPrice) * 100) : null,
        url: link?.href
      };
    }).filter(p => p.partNumber && p.name && p.price);
  });
  
  await page.close();
  return products;
}

async function sendTelegram(botToken, chatId, message) {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: 'HTML',
      disable_web_page_preview: false
    })
  });
  
  if (!response.ok) {
    console.error('Telegram error:', await response.text());
  }
  return response.ok;
}

async function runScraper(env) {
  console.log('Starting scrape...');
  
  const browser = await puppeteer.launch(env.BROWSER);
  
  try {
    const products = await scrapeProducts(browser);
    console.log(`Found ${products.length} total products`);
    
    // Filter for matching products
    const matching = products.filter(matchesFilter);
    console.log(`${matching.length} match filter (MacBook Pro 32GB M4/M5)`);
    
    // Get previous state
    const seenData = await env.REFURB_KV.get('seen', 'json') || [];
    const seenSet = new Set(seenData);
    
    // Find new matching products
    const newMatching = matching.filter(p => !seenSet.has(p.partNumber));
    
    // Send notifications for new products
    if (newMatching.length > 0 && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
      console.log(`🚨 ${newMatching.length} NEW matching product(s)!`);
      
      for (const p of newMatching) {
        const savings = p.savingsPercent ? ` (-${p.savingsPercent}%)` : '';
        const msg = `🚨 <b>MacBook Pro 32GB Available!</b>\n\n` +
          `💰 <b>$${p.price.toLocaleString()}</b>${savings}\n` +
          `<a href="${p.url}">${p.name}</a>\n\n` +
          `⚡ <i>Act fast - refurbished units sell quickly!</i>`;
        
        await sendTelegram(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID, msg);
      }
    }
    
    // Update seen list
    const newSeen = [...new Set([...seenData, ...matching.map(p => p.partNumber)])];
    await env.REFURB_KV.put('seen', JSON.stringify(newSeen));
    await env.REFURB_KV.put('lastRun', new Date().toISOString());
    await env.REFURB_KV.put('lastProducts', JSON.stringify(products));
    
    return {
      total: products.length,
      matching: matching.length,
      new: newMatching.length
    };
    
  } finally {
    await browser.close();
  }
}

export default {
  async scheduled(event, env, ctx) {
    console.log('Cron triggered:', new Date().toISOString());
    const result = await runScraper(env);
    console.log('Result:', JSON.stringify(result));
  },
  
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    
    if (url.pathname === '/run') {
      const result = await runScraper(env);
      return Response.json(result);
    }
    
    if (url.pathname === '/status') {
      const lastRun = await env.REFURB_KV.get('lastRun');
      const seen = await env.REFURB_KV.get('seen', 'json') || [];
      return Response.json({ lastRun, seenCount: seen.length });
    }
    
    if (url.pathname === '/products') {
      const products = await env.REFURB_KV.get('lastProducts', 'json') || [];
      return Response.json(products);
    }
    
    if (url.pathname === '/test') {
      // Send a test notification
      if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
        await sendTelegram(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID, 
          '✅ Test notification from Apple Refurb Watcher!');
        return new Response('Test notification sent!');
      }
      return new Response('Telegram not configured', { status: 500 });
    }
    
    return new Response(`
Apple Refurbished Watcher

Endpoints:
  /run      - Manually trigger a scrape
  /status   - Check last run time
  /products - View last scraped products
  /test     - Send test Telegram notification

Runs automatically every 5 minutes via cron.
Looking for: MacBook Pro 32GB (M4/M5 Pro/Max)
    `.trim());
  }
};
