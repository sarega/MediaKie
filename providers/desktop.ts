import {sharing} from './desktop-sharing';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { Express } from 'express';

// Only the bundled host reads the bootstrap nonce from the private child pipe.
// No native commands are exposed to other pages.
export function installDesktopSession(app: Express, port: number) {
  const access=sharing(app,port);
  let launch = randomBytes(32).toString('hex');
  const cookie = 'mk_desktop=' + randomBytes(32).toString('hex');
  app.use((req, res, next) => {
    if (res.locals.browserAccess) return next();
    if (req.headers.host !== '127.0.0.1:' + port) return res.sendStatus(403);
    res.set({ 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    if (launch && req.method === 'GET' && req.path === '/launch/' + launch) {
      launch = '';
      res.set({ 'Cache-Control': 'no-store', 'Set-Cookie': cookie + '; Path=/; HttpOnly; SameSite=Strict' });
      return res.redirect(303, '/');
    }
    if (!req.headers.cookie?.split(/;\s*/).includes(cookie)) return res.sendStatus(403);
    next();
  });
  return (server: Server) => {
    process.stdin.once('end', async () => {
      access.stop();
      const deadline = setTimeout(() => process.exit(1), 3500);
      const drained = new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        await app.locals.stopRenders?.();
        await drained;
      } finally {
        clearTimeout(deadline);
        process.exit(0);
      }
    });
    access.listen();
    process.stdin.resume();
    process.stdout.write('MK_READY ' + launch + '\n');
  };
}
