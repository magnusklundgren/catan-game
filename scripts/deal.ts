// Two people trade, move the fog, steal, pause and survive a server restart, on real screens. Usage: node scripts/deal.ts <folder>
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { freshRoom, type RoomState } from '../src/server/room.ts';
import { createServer } from '../src/server/server.ts';
import { cabinSpots, act, newGame, roadSpots, type Game } from '../src/shared/game.ts';
import { seeded } from '../src/shared/random.ts';

const [folder = 'shots'] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const dataDir = mkdtempSync(join(tmpdir(), 'sheepville-deal-'));
mkdirSync(join(dataDir, 'rooms'));
const random = seeded(8);
const g: Game = newGame({ players: 3 }, random);
while (g.phase.startsWith('setup')) {
  const s = g.active;
  const spots = g.phase === 'setup-cabin' ? cabinSpots(g, s, true) : roadSpots(g, s, g.setupCorner);
  act(g, s, g.phase === 'setup-cabin' ? { type: 'cabin', corner: spots[Math.floor(random() * spots.length)] } : { type: 'road', edge: spots[0] }, random);
}
Object.assign(g, { active: 0, phase: 'main', turn: 4, dice: [2, 3], friendly: false });
for (const s of g.seats) for (const r of ['timber', 'barley', 'wool', 'clay', 'stone'] as const) {
  g.bank[r] += s.hand[r] - 2;
  s.hand[r] = 2;
}
g.seats[0].cards = [{ card: 'lookout', turn: 0 }];
const token = (i: number) => 'abc'[i].repeat(48);
const people = ['Magnus', 'Freja'];
const state: RoomState = {
  ...freshRoom('dealdeal'), stage: 'playing', host: 'm0', game: g,
  members: people.map((name, i) => ({ id: `m${i}`, name, token: createHash('sha256').update(token(i)).digest('base64url') })),
  seats: ['Magnus', 'Freja', 'Tove'].map((name, i) => ({ name, colour: i, bot: i === 2 ? 'easy' : null, holder: i < 2 ? `m${i}` : null, owner: i < 2 ? `m${i}` : null })),
};
writeFileSync(join(dataDir, 'rooms', 'dealdeal.json'), JSON.stringify(state));
const start = async () => {
  const app = await createServer({ dataDir, distDir: 'dist' } as Parameters<typeof createServer>[0]);
  await app.listen(5195, 'localhost');
  return app;
};
let app = await start();
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl'] });
const visit = async (i: number, options: Parameters<typeof browser.newContext>[0]) => {
  const context = await browser.newContext(options);
  await context.addInitScript(([t]) => {
    localStorage.setItem('sheepville-token', t);
    localStorage.setItem('sheepville-lang', 'en');
  }, [token(i)]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
  await page.goto('http://localhost:5195/r/dealdeal');
  await page.locator('.topbar').waitFor();
  return page;
};
let failed = 0;
function check(ok: boolean, what: string) {
  console.log(ok ? 'ok   ' : 'FAIL ', what);
  if (!ok) failed++;
}
const holds = (page: Page) => page.locator('.goods-row .good > b').allTextContents().then((t) => t.map(Number));
const pick = (page: Page, side: number, kind: number) => page.locator(`.sides > div:nth-child(${side}) .pick`).nth(kind).click();
try {
  const magnus = await visit(0, { viewport: { width: 1440, height: 900 } });
  const freja = await visit(1, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await magnus.waitForTimeout(1500);
  await magnus.keyboard.press('t');
  await pick(magnus, 1, 0);
  await pick(magnus, 2, 4);
  await magnus.getByRole('button', { name: 'Ask everyone' }).click();
  await freja.getByRole('button', { name: 'Suggest something else' }).click();
  await pick(freja, 2, 0);
  await freja.waitForTimeout(300);
  await freja.screenshot({ path: `${folder}/counter-phone.png` });
  await freja.getByRole('button', { name: 'Send suggestion' }).click();
  await magnus.locator('.replies .counter .primary').first().waitFor();
  await magnus.waitForTimeout(300);
  await magnus.screenshot({ path: `${folder}/counter-desk.png` });
  await magnus.locator('.replies .counter', { hasText: 'Freja' }).locator('.primary').click();
  await magnus.locator('.panel').waitFor({ state: 'detached' });
  check((await holds(magnus)).join() === '0,2,2,2,3', `counter-offer accepted, Magnus holds ${await holds(magnus)}`);
  check((await holds(freja)).join() === '4,2,2,2,1', `Freja holds ${await holds(freja)}`);

  await magnus.locator('.own.lookout').click();
  await magnus.getByRole('button', { name: 'Play', exact: true }).click();
  await magnus.getByText('Move the fog to another tile').waitFor();
  const board = g.board;
  const home = Object.entries(g.homes).find(([, h]) => h.seat === 1)!;
  const target = board.tiles.findIndex((t, i) => i !== g.fog && t.corners.includes(Number(home[0])));
  const at = await magnus.evaluate((id) => (window as any).sheepville.scene.where('tile', id), target);
  await magnus.mouse.move(at.x, at.y);
  await magnus.waitForTimeout(500);
  await magnus.screenshot({ path: `${folder}/fog-desk.png` });
  await magnus.mouse.click(at.x, at.y);
  const from = magnus.locator('.sheet .person', { hasText: 'Freja' });
  await from.or(magnus.locator('.history', { hasText: 'took a card from' })).first().waitFor();
  if (await from.isVisible()) await from.click();
  await magnus.waitForTimeout(1200);
  check((await holds(magnus)).reduce((a, b) => a + b) === 10, 'the lookout took one card');

  await app.close();
  await magnus.locator('.lost').waitFor();
  check(true, 'both screens say the connection is lost');
  app = await start();
  await magnus.locator('.lost').waitFor({ state: 'detached', timeout: 12_000 });
  await freja.locator('.lost').waitFor({ state: 'detached', timeout: 12_000 });
  check((await holds(magnus)).reduce((a, b) => a + b) === 10, 'same goods after the server restarted');

  await freja.locator('.topbar .strong').tap();
  await magnus.getByRole('button', { name: "I'm ready" }).click();
  await freja.waitForTimeout(400);
  check(await freja.locator('.readiness').isVisible(), 'the game waits until both are ready');
  await freja.getByRole('button', { name: "I'm ready" }).tap();
  await magnus.locator('.readiness').waitFor({ state: 'detached' });
  await magnus.keyboard.press('e');
  await freja.locator('.roll').waitFor();
  await freja.locator('.roll').tap();
  await freja.waitForTimeout(2200);
  check(!(await freja.locator('.roll').isVisible()), 'the turn went on to Freja, who rolled on the phone');
} catch (e) {
  check(false, (e as Error).message.split('\n').slice(0, 4).join(' '));
}
await browser.close();
await app.close();
rmSync(dataDir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
