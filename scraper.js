#!/usr/bin/env node
/**
 * Apple Refurbished Store Scraper
 * 
 * Scrapes product listings from Apple's Certified Refurbished store.
 * Requires Chrome running with remote debugging on port 9222.
 * 
 * Usage:
 *   ./scraper.js                    # Scrape all categories
 *   ./scraper.js mac                # Scrape only Mac category
 *   ./scraper.js mac ipad           # Scrape Mac and iPad
 *   ./scraper.js --json             # Output as JSON
 *   ./scraper.js --csv              # Output as CSV
 *   ./scraper.js --watch            # Watch for changes (runs every 5 min)
 *   ./scraper.js --output data.json # Save to file
 */

import puppeteer from 'puppeteer-core';
import fs from 'fs';

const CATEGORIES = {
  mac: 'https://www.apple.com/shop/refurbished/mac',
  ipad: 'https://www.apple.com/shop/refurbished/ipad',
  iphone: 'https://www.apple.com/shop/refurbished/iphone',
  watch: 'https://www.apple.com/shop/refurbished/watch',
  airpods: 'https://www.apple.com/shop/refurbished/airpods',
  appletv: 'https://www.apple.com/shop/refurbished/appletv',
  homepod: 'https://www.apple.com/shop/refurbished/homepod',
  accessories: 'https://www.apple.com/shop/refurbished/accessories'
};

async function connectBrowser() {
  return puppeteer.connect({
    browserURL: 'http://localhost:9222',
    defaultViewport: null
  });
}

async function scrapeCategory(page, category, url) {
  console.error(`Scraping ${category}...`);
  
  await page.goto(url, { waitUntil: 'networkidle2' });
  
  // Wait for products to load
  await page.waitForSelector('li.rf-refurb-producttile', { timeout: 10000 }).catch(() => {
    console.error(`  No products found for ${category}`);
    return [];
  });
  
  // Scroll to bottom to ensure all products are loaded
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await new Promise(r => setTimeout(r, 500));
  
  const products = await page.evaluate((cat) => {
    return Array.from(document.querySelectorAll('li.rf-refurb-producttile')).map(tile => {
      const link = tile.querySelector('a.rf-refurb-producttile-link');
      const img = tile.querySelector('img');
      const name = link?.textContent?.trim();
      const partNumber = link?.getAttribute('data-part-number');
      
      // Price is in the last span with this class
      const priceSpans = tile.querySelectorAll('span.rf-refurb-producttile-currentprice');
      const priceText = priceSpans[priceSpans.length - 1]?.textContent?.replace('Now', '').trim();
      const price = priceText ? parseFloat(priceText.replace(/[$,]/g, '')) : null;
      
      const originalText = tile.querySelector('.rf-refurb-price-previousprice')?.textContent?.replace('Was', '').trim();
      const originalPrice = originalText ? parseFloat(originalText.replace(/[$,]/g, '')) : null;
      
      const savingsText = tile.querySelector('.rf-refurb-price-savingsprice')?.textContent?.trim();
      const savings = savingsText ? parseFloat(savingsText.replace(/[^0-9.]/g, '')) : null;
      
      return {
        category: cat,
        name,
        partNumber,
        price,
        originalPrice,
        savings,
        savingsPercent: originalPrice && price ? Math.round((1 - price / originalPrice) * 100) : null,
        url: link?.href,
        image: img?.src,
        scrapedAt: new Date().toISOString()
      };
    });
  }, category);
  
  console.error(`  Found ${products.length} products`);
  return products;
}

async function scrapeAll(categories) {
  const browser = await connectBrowser();
  const pages = await browser.pages();
  const page = pages[0] || await browser.newPage();
  
  const allProducts = [];
  
  for (const category of categories) {
    const url = CATEGORIES[category.toLowerCase()];
    if (!url) {
      console.error(`Unknown category: ${category}`);
      continue;
    }
    
    const products = await scrapeCategory(page, category, url);
    allProducts.push(...products);
  }
  
  await browser.disconnect();
  return allProducts;
}

function formatCSV(products) {
  if (products.length === 0) return '';
  
  const headers = ['category', 'name', 'partNumber', 'price', 'originalPrice', 'savings', 'savingsPercent', 'url'];
  const rows = products.map(p => 
    headers.map(h => {
      const val = p[h];
      if (val === null || val === undefined) return '';
      if (typeof val === 'string' && (val.includes(',') || val.includes('"'))) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    }).join(',')
  );
  
  return [headers.join(','), ...rows].join('\n');
}

function formatTable(products) {
  if (products.length === 0) return 'No products found.';
  
  // Group by category
  const byCategory = {};
  for (const p of products) {
    if (!byCategory[p.category]) byCategory[p.category] = [];
    byCategory[p.category].push(p);
  }
  
  let output = '';
  for (const [cat, prods] of Object.entries(byCategory)) {
    output += `\n=== ${cat.toUpperCase()} (${prods.length} products) ===\n\n`;
    
    // Sort by price
    prods.sort((a, b) => (a.price || 0) - (b.price || 0));
    
    for (const p of prods) {
      const savings = p.savingsPercent ? ` (-${p.savingsPercent}%)` : '';
      output += `$${p.price?.toLocaleString() || '???'} ${p.name}${savings}\n`;
    }
  }
  
  return output;
}

async function watch(categories, interval = 300000) {
  let previousProducts = [];
  
  while (true) {
    const products = await scrapeAll(categories);
    
    // Find new products
    const previousIds = new Set(previousProducts.map(p => p.partNumber));
    const newProducts = products.filter(p => !previousIds.has(p.partNumber));
    
    // Find removed products
    const currentIds = new Set(products.map(p => p.partNumber));
    const removedProducts = previousProducts.filter(p => !currentIds.has(p.partNumber));
    
    if (newProducts.length > 0) {
      console.log('\n🆕 NEW PRODUCTS:');
      for (const p of newProducts) {
        console.log(`  $${p.price} - ${p.name}`);
      }
    }
    
    if (removedProducts.length > 0) {
      console.log('\n❌ REMOVED PRODUCTS:');
      for (const p of removedProducts) {
        console.log(`  $${p.price} - ${p.name}`);
      }
    }
    
    if (newProducts.length === 0 && removedProducts.length === 0 && previousProducts.length > 0) {
      console.error(`[${new Date().toLocaleTimeString()}] No changes detected.`);
    }
    
    previousProducts = products;
    
    console.error(`\nWaiting ${interval / 60000} minutes before next check...`);
    await new Promise(r => setTimeout(r, interval));
  }
}

// CLI
async function main() {
  const args = process.argv.slice(2);
  
  let outputFormat = 'table';
  let outputFile = null;
  let watchMode = false;
  let categories = [];
  
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') outputFormat = 'json';
    else if (arg === '--csv') outputFormat = 'csv';
    else if (arg === '--watch') watchMode = true;
    else if (arg === '--output' || arg === '-o') outputFile = args[++i];
    else if (arg === '--help' || arg === '-h') {
      console.log(`
Apple Refurbished Store Scraper

Usage:
  ./scraper.js [options] [categories...]

Categories:
  mac, ipad, iphone, watch, airpods, appletv, homepod, accessories
  (default: all)

Options:
  --json          Output as JSON
  --csv           Output as CSV
  --watch         Watch for changes (every 5 min)
  --output, -o    Save output to file
  --help, -h      Show this help
      `);
      process.exit(0);
    }
    else if (!arg.startsWith('-')) {
      categories.push(arg);
    }
  }
  
  // Default to all categories
  if (categories.length === 0) {
    categories = Object.keys(CATEGORIES);
  }
  
  if (watchMode) {
    await watch(categories);
    return;
  }
  
  const products = await scrapeAll(categories);
  
  let output;
  if (outputFormat === 'json') {
    output = JSON.stringify(products, null, 2);
  } else if (outputFormat === 'csv') {
    output = formatCSV(products);
  } else {
    output = formatTable(products);
  }
  
  if (outputFile) {
    fs.writeFileSync(outputFile, output);
    console.error(`Saved to ${outputFile}`);
  } else {
    console.log(output);
  }
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
