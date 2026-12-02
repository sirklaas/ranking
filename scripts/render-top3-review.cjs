const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1200 }, deviceScaleFactor: 1 });
    for (const id of ['standard', 'halloween', 'christmas']) {
      const file = path.resolve(__dirname, '../docs/top3-review', id);
      await page.goto('file://' + file + '.html');
      await page.locator('img').evaluateAll(imgs => Promise.all(imgs.map(i => i.decode())));
      await page.addStyleTag({ content: 'textarea,nav{display:none}' });
      await page.screenshot({ path: file + '.png', fullPage: true });
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
