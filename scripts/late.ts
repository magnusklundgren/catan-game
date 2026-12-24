// Photographs what an evening rarely reaches: a full six-player table, every sheet, and the end. Usage: node scripts/late.ts <folder>
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { freshRoom, type RoomState } from '../src/server/room.ts';
import { createServer } from '../src/server/server.ts';
import { botAction, botReply } from '../src/shared/bot.ts';
import { act, newGame, viewOf, visiblePoints, waitingFor, type Game } from '../src/shared/game.ts';
import { seeded } from '../src/shared/random.ts';

const [folder = 'shots'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const dataDir = mkdtempSync(join(tmpdir(), 'sheepville-late-'));
mkdirSync(join(dataDir, 'rooms'));
const token = 'a'.repeat(48);
const names = ['Magnus', 'Freja', 'Bjørn', 'Tove', 'Sten', 'Alma'];

function playUntil(players: number, seed: number, stop: (g: Game) => boolean): Game {
  const random = seeded(seed);
  const g = newGame({ players }, random);
  for (let i = 0; i < 6000 && g.phase !== 'over' && !stop(g); i++) {
    if (g.phase === 'main' && g.offers.length) for (let s = 0; s < players; s++) {
      const reply = s === g.active ? null : botReply(viewOf(g, s), 'hard', random);
      if (reply) act(g, s, reply, random);
    }
    const [s] = waitingFor(g);
    act(g, s, botAction(viewOf(g, s), 'hard', random), random);
  }
  return g;
}
function save(code: string, g: Game, human: boolean) {
  const state: RoomState = {
    ...freshRoom(code), stage: 'playing', host: 'me', game: g, members: [{ id: 'me', name: 'Magnus', token: createHash('sha256').update(token).digest('base64url') }],
    seats: g.seats.map((_, i) => ({ name: names[i], colour: i, bot: human && i === 0 ? null : 'hard', holder: human && i === 0 ? 'me' : null, owner: human && i === 0 ? 'me' : null })),
  };
  writeFileSync(join(dataDir, 'rooms', `${code}.json`), JSON.stringify(state));
}
const rich = (g: Game) => g.active === 0 && g.phase === 'main' && !g.offers.length && g.seats.some((_, i) => visiblePoints(g, i) >= 7);
const six = playUntil(6, 5, rich);
six.playedCard = false;
six.seats[0].cards = (['lookout', 'builders', 'harvest', 'levy', 'landmark'] as const).map((card) => ({ card, turn: 0 }));
for (const r of ['timber', 'barley', 'wool', 'clay', 'stone'] as const) {
  six.bank[r] += six.seats[0].hand[r] - 3;
  six.seats[0].hand[r] = 3;
}
save('sixsixs2', six, true);
const seven = structuredClone(six);
seven.phase = 'discard';
seven.owed = seven.seats.map((_, i) => (i === 0 ? 7 : 0));
save('sevensev', seven, true);
const buying = structuredClone(six);
buying.seats[0].cards = [];
buying.deck.push('builders');
save('buybuybu', buying, true);
const end = playUntil(4, 11, (g) => g.seats.some((_, i) => visiblePoints(g, i) >= 9));
save('endendnd', end, false);

const app = await createServer({ dataDir, distDir: 'dist', room: { think: () => 120 } } as Parameters<typeof createServer>[0]);
await new Promise<void>((r) => app.server.listen(5196, '127.0.0.1', r));
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl'] });
const problems: string[] = [];
const sizes = {
  desk: { viewport: { width: 1366, height: 768 } },
  sideways: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  tablet: { viewport: { width: 1024, height: 768 } },
  phone: { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const visit = async (who: keyof typeof sizes, code: string, lang: string) => {
  const context = await browser.newContext(sizes[who]);
  await context.addInitScript(([t, l]) => {
    localStorage.setItem('sheepville-token', t);
    localStorage.setItem('sheepville-lang', l);
  }, [token, lang]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
  await page.goto(`http://127.0.0.1:5196/r/${code}`);
  await page.locator('.topbar').waitFor({ timeout: 8000 });
  await page.waitForTimeout(1200);
  if (await page.locator('.readiness').isVisible()) await page.locator('.sheet .primary').click();
  await page.waitForTimeout(1200);
  return page;
};
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${folder}/${name}.png` });
};
/** Anything that sticks out of the screen or is cut off. */
const overflow = (page: Page, where: string) => page.evaluate(() => [...document.querySelectorAll('button, .status, .sheet, .panel, .tray, .name')].filter((e) => {
  const r = e.getBoundingClientRect();
  return r.width && !e.closest('.history') && (r.left < -1 || r.right > innerWidth + 1 || (e.matches('button') && e.scrollWidth > e.clientWidth + 2));
}).map((e) => `${e.className} "${e.textContent?.slice(0, 30)}"`)).then((list) => list.forEach((x) => problems.push(`${where} sticks out: ${x}`)));

for (const [who, lang] of [['desk', 'da'], ['phone', 'en']] as const) {
  const page = await visit(who, 'sixsixs2', lang);
  await shot(page, `${who}-six`);
  await overflow(page, `${who} six`);
  await page.locator('.own.harvest').click();
  await shot(page, `${who}-cards`);
  await overflow(page, `${who} cards`);
  await page.locator('.sheet .primary').click();
  await page.locator('.sheet .pick').nth(1).click();
  await shot(page, `${who}-harvest`);
  await page.keyboard.press('Escape');
  await page.locator('.sheet header .plain').click();
  await page.locator('.build:nth-child(3)').click();
  await shot(page, `${who}-towns`);
  await page.locator('.build:nth-child(5)').click();
  await shot(page, `${who}-trade`);
  await overflow(page, `${who} trade`);
  const ask = await page.locator('.panel.trade .primary').boundingBox();
  const panel = await page.locator('.panel.trade').boundingBox();
  if (!ask || !panel || ask.y + ask.height > panel.y + panel.height) problems.push(`${who}: trade buttons are out of sight`);
  await page.locator('.topbar button').last().click();
  await shot(page, `${who}-menu`);
  await overflow(page, `${who} menu`);
  await page.close();
  const pay = await visit(who, 'sevensev', lang);
  for (let i = 0; i < 4; i++) await pay.locator('.sheet .pick').nth(i).click();
  await shot(pay, `${who}-discard`);
  await overflow(pay, `${who} discard`);
  await pay.close();
  const shop = await visit(who, 'buybuybu', lang);
  await shot(shop, `${who}-no-cards`);
  await shop.locator('.build:nth-child(4)').click();
  await shop.locator('.big-card').waitFor();
  await shot(shop, `${who}-drew`);
  await shop.locator('.sheet .primary').click();
  if ((await shop.locator('.own').count()) < 1) problems.push(`${who}: the new card is not in sight`);
  await shot(shop, `${who}-owned`);
  await overflow(shop, `${who} owned`);
  await shop.close();
}
const sideways = await visit('sideways', 'sixsixs2', 'da');
await shot(sideways, 'sideways-six');
await overflow(sideways, 'sideways six');
await sideways.locator('.build:nth-child(5)').click();
await shot(sideways, 'sideways-trade');
await sideways.close();
const tablet = await visit('tablet', 'sixsixs2', 'en');
await shot(tablet, 'tablet-six');
await overflow(tablet, 'tablet six');
await tablet.close();
const last = await visit('desk', 'endendnd', 'en');
await last.locator('.ranking').waitFor({ timeout: 60_000 }).catch(() => problems.push('the game never ended'));
await last.waitForTimeout(600);
await shot(last, 'desk-result');
const small = await visit('phone', 'endendnd', 'da').catch(() => null);
if (small) await shot(small, 'phone-result');
await last.getByRole('button', { name: 'Play again' }).click();
await last.locator('.lobby').waitFor({ timeout: 8000 });
await shot(last, 'desk-again');
console.log(problems.length ? [...new Set(problems)].join('\n') : 'no problems');
await browser.close();
rmSync(dataDir, { recursive: true, force: true });
process.exit(problems.length ? 1 : 0);
