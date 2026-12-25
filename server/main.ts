import { fileURLToPath } from 'node:url';
import { startServer } from './server.ts';

const port = Number(process.env.PORT ?? 8795);
const host = process.env.HOST ?? '127.0.0.1';
const s = await startServer({ port, host, dir: fileURLToPath(new URL('../dist', import.meta.url)) });
console.log(`TERRA-FLUX: http://${host}:${s.port}`);
