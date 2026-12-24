// Plays a real evening in real browsers: one computer, one phone and bots. Usage: node scripts/evening.ts <folder> [turns]
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { createServer } from '../src/server/server.ts';

const [folder = 'shots', turns = '6'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const dataDir = mkdtempSync(join(tmpdir(), 'sheepville-evening-'));
const app = await createServer({ dataDir, distDir: 'dist' } as Parameters<typeof createServer>[0]);
const server = ('server' in app ? app.server : app) as import('node:http').Server;
await new Promise<void>((r) => server.listen(5197, '127.0.0.1', r));
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl'] });
const problems: string[] = [];
const person = async (name: string, options: Parameters<typeof browser.newContext>[0]) => {
  const page = await (await browser.newContext(options)).newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`${name}: ${m.text()}`));
  return page;
};
const desk = await person('desk', { viewport: { width: 1600, height: 900 }, locale: 'en-GB' });
const phone = await person('phone', { viewport: { width: 390, height: 844 }, locale: 'da-DK', isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
let n = 0;
const shot = async (page: Page, name: string) => {
  if (/help|seat|cards|discard|steal|offer|paused/.test(name)) await page.waitForTimeout(280);
  await page.screenshot({ path: `${folder}/${String(++n).padStart(2, '0')}-${name}.png` });
};
const until = async (page: Page, test: () => Promise<boolean>, ms = 25_000) => {
  const end = Date.now() + ms;
  while (!(await test())) {
    if (Date.now() > end) return false;
    await page.waitForTimeout(100);
  }
  return true;
};

try {
  await desk.goto('http://127.0.0.1:5197/');
  await desk.waitForTimeout(1500);
  await shot(desk, 'front');
  await desk.getByRole('button', { name: 'New game' }).click();
  await desk.fill('#name', 'Magnus');
  await desk.keyboard.press('Enter');
  await desk.getByRole('button', { name: 'Add a bot' }).waitFor();
  await phone.goto(desk.url());
  await phone.locator('#name').waitFor();
  await shot(phone, 'join-phone');
  await phone.fill('#name', 'Freja');
  await phone.keyboard.press('Enter');
  await phone.locator('.seats').waitFor();
  for (let i = 0; i < 2; i++) await desk.getByRole('button', { name: 'Add a bot' }).click();
  await desk.waitForTimeout(800);
  await shot(desk, 'lobby');
  await shot(phone, 'lobby-phone');
  await desk.getByRole('button', { name: 'Start the game' }).click();
  await desk.locator('.topbar').waitFor();
  await desk.waitForTimeout(2500);

  type Sheepville = { sheepville: { scene: { stage: { content: { children: unknown[] } }; choice: { kind: 'corner' | 'edge' | 'tile'; ids: number[] } | null; where: (k: string, id: number) => { x: number; y: number } } } };
  const spot = (page: Page) => page.evaluate(() => {
    const { scene } = (window as unknown as Sheepville).sheepville;
    const c = scene.choice;
    return c && c.ids.length ? scene.where(c.kind, c.ids[Math.floor(c.ids.length / 2)]) : null;
  });
  const people = [[desk, 'desk'], [phone, 'phone']] as const;
  const seen = new Set<string>();
  const once = async (page: Page, who: string, what: string) => {
    if (seen.has(who + what)) return;
    seen.add(who + what);
    await shot(page, `${what}-${who}`);
  };
  const place = async (page: Page, who: string) => {
    const at = await spot(page);
    if (!at) return false;
    await once(page, who, 'place');
    if (who === 'phone') {
      await page.touchscreen.tap(at.x, at.y);
      await page.waitForTimeout(350);
      await once(page, who, 'preview');
      await page.touchscreen.tap(at.x, at.y);
    } else await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(700);
    return true;
  };
  let ended = 0;
  const stop = Date.now() + 40_000;
  while (ended < Number(turns) && Date.now() < stop) {
    for (const [page, who] of people) {
      const click = async (selector: string) => {
        const b = page.locator(selector).first();
        if (!(await b.isVisible()) || !(await b.isEnabled())) return false;
        await b.click({ timeout: 2000 }).catch((e: Error) => problems.push(`${who} could not click ${selector}: ${e.message.split('\n').slice(0, 12).join(' ')}`));
        await page.waitForTimeout(250);
        return true;
      };
      if (await page.locator('.big-card').isVisible()) {
        await once(page, who, 'drew');
        await click('.sheet .primary');
        continue;
      }
      const sheet = page.locator('.sheet .stepper');
      if (await sheet.isVisible()) {
        await once(page, who, 'discard');
        for (let i = 0; i < 12; i++) if (!(await click('.sheet .pick:enabled'))) break;
        await click('.sheet .primary');
        continue;
      }
      if (await page.locator('.sheet .person').first().isVisible()) {
        await once(page, who, 'steal');
        await click('.sheet .person');
        continue;
      }
      if (await page.locator('.panel.offer').isVisible()) {
        await once(page, who, 'offer');
        if (await click('.panel.offer .row .primary') || await click('.panel.offer .row .quiet')) continue;
      }
      if (await place(page, who)) continue;
      await page.locator('.roll:enabled').first().isVisible() && await once(page, who, 'to-roll');
      if (await click('.roll')) {
        await page.waitForTimeout(500);
        await once(page, who, 'rolling');
        if (!seen.has(who + 'flying')) {
          for (let i = 0; i < 25 && !(await page.evaluate(() => (window as unknown as Sheepville).sheepville.scene.stage.content.children.length > 2)); i++) await page.waitForTimeout(60);
          if (await page.evaluate(() => (window as unknown as Sheepville).sheepville.scene.stage.content.children.length > 2)) {
            await page.waitForTimeout(350);
            await once(page, who, 'flying');
          }
        }
        continue;
      }
      if (await page.locator('.build.end').isVisible() && await page.locator('.build.end').isEnabled()) {
        for (const i of [3, 2, 1, 4]) {
          if (await click(`.build:nth-child(${i})`)) {
            await page.waitForTimeout(400);
            if (await page.locator('.big-card').isVisible()) {
              await once(page, who, 'drew');
              await click('.sheet .primary');
            } else if (await place(page, who)) await once(page, who, 'built');
            if (await page.locator('.status .quiet').isVisible()) await click('.status .quiet');
          }
        }
        if (await click('.build:nth-child(5)')) {
          await click('.sides > div:nth-child(1) .pick:enabled');
          const get = page.locator('.sides > div:nth-child(2) .pick:enabled');
          if (await get.count()) await get.last().click();
          await once(page, who, 'trade');
          await click('.panel.trade .primary');
          await page.waitForTimeout(1500);
          await once(page, who, 'offered');
          if (!(await click('.panel.offer .replies .primary'))) await click('.panel.offer header .quiet');
          if (await page.locator('.panel.trade').isVisible()) await click('.panel.trade header .plain');
        }
        if (await click('.build.end')) ended++;
      }
    }
    await desk.waitForTimeout(150);
  }
  console.log('turns played by people:', ended);
  await desk.mouse.move(700, 300);
  await desk.waitForTimeout(1200);
  await shot(desk, 'table');
  await shot(phone, 'table-phone');
  await desk.keyboard.press('v');
  await desk.waitForTimeout(1500);
  await shot(desk, 'above');
  await desk.keyboard.press('v');
  await desk.getByRole('button', { name: 'How to play' }).click();
  await shot(desk, 'help');
  await desk.keyboard.press('Escape');
  await desk.locator('.players button').nth(1).click();
  await shot(desk, 'seat');
  await desk.keyboard.press('Escape');
  if (await phone.locator('.own').count()) {
    await phone.locator('.own').first().tap();
    await shot(phone, 'cards-phone');
    await phone.locator('.sheet header .plain').tap();
  }
  await phone.locator('.topbar .strong').tap();
  await desk.locator('.readiness').waitFor();
  await phone.waitForTimeout(400);
  await shot(desk, 'paused');
  await shot(phone, 'paused-phone');
  await phone.close();
  await desk.waitForTimeout(700);
  await shot(desk, 'paused-left');
  await desk.reload();
  await desk.locator('.readiness').waitFor();
  await desk.getByRole('button', { name: 'Let a bot play' }).click();
  await desk.getByRole('button', { name: "I'm ready" }).click();
  console.log('game resumed after reload and takeover:', await until(desk, async () => !(await desk.locator('.readiness').isVisible()), 5000));
  await desk.waitForTimeout(1500);
  await shot(desk, 'resumed');
} catch (e) {
  problems.push(`stopped: ${(e as Error).message}`);
  await shot(desk, 'stopped').catch(() => {});
}
console.log(problems.length ? [...new Set(problems)].join('\n') : 'no browser errors');
await browser.close();
rmSync(dataDir, { recursive: true, force: true });
process.exit(problems.length ? 1 : 0);
