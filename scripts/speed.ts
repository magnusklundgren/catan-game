// Measures how long one frame takes, one view at a time so they don't disturb each other.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl-egl'],
});
for (const [name, width, height, dpr] of [['desk 1600x1000', 1600, 1000, 1], ['desk 2560x1440', 2560, 1440, 1], ['phone', 390, 844, 2]] as const) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: name === 'phone', hasTouch: name === 'phone' });
  for (const tab of ['four', 'six']) {
    await page.goto(`http://localhost:5198/models.html?tab=${tab}&lang=en`);
    await page.waitForFunction('window.sheepville?.settled()');
    const ms = await page.evaluate(() => {
      const { renderer, scene, camera } = (window as any).sheepville.stage;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const pixel = new Uint8Array(4);
      // Reading a pixel back waits until the GPU has really finished.
      const draw = () => { renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); };
      for (let i = 0; i < 10; i++) draw();
      const start = performance.now();
      for (let i = 0; i < 40; i++) draw();
      return (performance.now() - start) / 40;
    });
    const { triangles, calls } = await page.evaluate('window.sheepville.info()') as Record<string, number>;
    console.log(`${name} ${tab}: ${ms.toFixed(1)} ms a frame, ${triangles} triangles, ${calls} draw calls`);
  }
  await page.close();
}
await browser.close();
await server.close();
