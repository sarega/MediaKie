import {sharing} from './desktop-sharing';
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import express, { type Express } from 'express';

// Only the bundled host reads the bootstrap nonce from the private child pipe.
// No native commands are exposed to other pages.
export function installDesktopSession(app: Express, port: number) {
  const access=sharing(app,port);
  let launch = randomBytes(32).toString('hex');
  const cookie = 'mk_desktop=' + randomBytes(32).toString('hex');
  app.use((req, res, next) => {
    if (res.locals.browserAccess) return next();
    const h = (req.headers.host || '').toLowerCase();
    if (h !== '127.0.0.1:' + port && h !== 'localhost:' + port) return res.sendStatus(403);
    res.set({ 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    if (launch && req.method === 'GET' && req.path === '/launch/' + launch) {
      launch = '';
      res.set({ 'Cache-Control': 'no-store', 'Set-Cookie': cookie + '; Path=/; HttpOnly; SameSite=Lax' });
      return res.redirect(303, '/');
    }
    if (!req.headers.cookie?.split(/;\s*/).includes(cookie)) return res.sendStatus(403);
    next();
  });
  // Local-desktop-only LAN sharing & QR code control endpoints (blocked for remote LAN clients).
  app.get('/api/desktop/sharing', async (_req, res) => {
    if (res.locals.remoteAccess) return res.sendStatus(403);
    res.json(await access.control('status'));
  });
  app.post('/api/desktop/sharing', express.json({ limit: '4kb' }), async (req, res) => {
    if (res.locals.remoteAccess) return res.sendStatus(403);
    try {
      const cmd = req.body?.enabled ? 'on' : 'off';
      res.json(await access.control(cmd));
    } catch (e: any) {
      res.status(400).json({ error: e?.message || 'Unable to update LAN sharing' });
    }
  });
  app.post('/api/desktop/sharing/approve', express.json({ limit: '4kb' }), async (req, res) => {
    if (res.locals.remoteAccess) return res.sendStatus(403);
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    const allow = Boolean(req.body?.allow);
    if (!id) return res.status(400).json({ error: 'Missing request id' });
    const result = access.approve(id, allow);
    if (!result.ok) return res.status(404).json(result);
    res.json(result);
  });
  return (server: Server) => {
    process.stdin.once('end', async () => {
      access.stop();
      app.locals.stopCamera?.();
      const deadline = setTimeout(() => process.exit(1), 3500);
      const drained = new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        await Promise.all([app.locals.stopRenders?.(),app.locals.stopWorkshopAgents?.(),app.locals.stopWorkshopTablet?.(),app.locals.stopProductionBloodshot?.(),app.locals.stopProductionEngines?.(),app.locals.stopEngineMaintenance?.()]);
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
