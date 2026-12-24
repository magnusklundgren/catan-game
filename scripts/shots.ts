// Takes pictures of the model viewer. Usage: node scripts/shots.ts <folder> [tab ...]
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [folder = 'shots', ...only] = process.argv.slice(2);
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl'],
});
const tabs = only.length ? only : ['four', 'six', 'tiles', 'pieces', 'extras', 'four-above=1', 'six-lang=da&low=1', 'extras-roll=1'];
const sizes = [['desk', 1600, 1000], ['phone', 390, 844]] as const;
// Side by side. Frame rates measured this way are too low, so scripts/speed.ts measures those alone.
await Promise.all(sizes.flatMap(([name, width, height]) => tabs.map(async (tab) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: name === 'desk' ? 1 : 2, isMobile: name === 'phone', hasTouch: name === 'phone' });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(name, tab, m.text().slice(0, 600)); });
  page.on('pageerror', (e) => console.log(name, tab, 'PAGE ERROR', e.message));
  await page.goto(`http://localhost:5199/models.html?tab=${tab.replace('-', '&')}${tab.includes('lang') ? '' : '&lang=en'}`);
  await page.waitForFunction('window.sheepville?.settled()', null, { timeout: 60000 });
  if (tab.includes('low')) await page.evaluate("window.sheepville.stage.view(0.8, 1.08, 17, undefined, false)");
  if (tab.includes('roll')) await page.evaluate("void window.sheepville.roll(6, 2)");
  if (tab.includes('-')) await page.waitForTimeout(500);
  await page.screenshot({ path: `${folder}/${name}-${tab}.png` });
  await page.close();
})));
await browser.close();
await server.close();
