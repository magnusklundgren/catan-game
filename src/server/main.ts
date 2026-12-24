import path from 'node:path';
import { createServer } from './server.ts';

const port = Number(process.env.PORT ?? 3000);
const dev = process.argv.includes('--dev');
const app = await createServer({ dataDir: path.resolve(process.env.DATA_DIR ?? 'data'), dev });
if (process.env.SOCKET) {
  await app.listenOnFile(process.env.SOCKET);
  console.log(`Sheepville is open on ${process.env.SOCKET}`);
} else {
  await app.listen(port, process.env.HOST ?? (dev ? 'localhost' : undefined));
  console.log(`Sheepville is open on http://localhost:${port}`);
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void app.close().then(() => process.exit(0)));
