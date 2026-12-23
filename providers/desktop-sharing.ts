import {randomBytes, timingSafeEqual} from 'node:crypto';
import {createServer, type Server} from 'node:http';
import {hostname, networkInterfaces} from 'node:os';
import {createInterface} from 'node:readline';
import express from 'express';

const PRIVATE_IPV4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

export function listPrivateAddresses(): string[] {
  const ranked: Array<{addr: string; priority: number}> = [];
  const seen = new Set<string>();
  for (const [iface, entries] of Object.entries(networkInterfaces())) {
    for (const a of entries || []) {
      if (!a || a.internal || a.family !== 'IPv4' || !PRIVATE_IPV4.test(a.address) || seen.has(a.address)) continue;
      seen.add(a.address);
      // Prefer Wi-Fi (en0) and standard LAN subnets (192.168 / 10) over virtual bridges.
      let priority = 50;
      if (iface === 'en0') priority -= 20;
      else if (iface.startsWith('en')) priority -= 10;
      if (a.address.startsWith('192.168.')) priority -= 8;
      else if (a.address.startsWith('10.')) priority -= 5;
      else if (a.address.startsWith('100.')) priority += 10;
      ranked.push({addr: a.address, priority});
    }
  }
  return ranked.sort((a, b) => a.priority - b.priority).map((r) => r.addr);
}

function privateAddress() {
  return listPrivateAddresses()[0];
}

function codeMatches(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string' || !expected) return false;
  const a = Buffer.from(provided.trim().toLowerCase());
  const b = Buffer.from(expected.toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sharing(app: express.Express, port: number, address?: () => string | undefined) {
  let lan: Server | undefined, host = '', password = '', browser = '';
  let addresses: string[] = [];
  let validLanHosts = new Set<string>();
  const sessions = new Map<string, number>();
  const key = () => randomBytes(32).toString('hex');
  const localHosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);
  const stop = () => {
    const previous = lan;
    lan = undefined;
    host = password = '';
    addresses = [];
    validLanHosts.clear();
    for (const k of sessions.keys()) if (k.startsWith('mk_lan=')) sessions.delete(k);
    previous?.close();
    previous?.closeAllConnections();
  };
  const login = (res: express.Response, remote = false) => {
    const token = (remote ? 'mk_lan=' : 'mk_browser=') + key();
    sessions.set(token, Date.now());
    // SameSite=Lax allows top-level QR scan redirects on iOS Safari / Android Chrome
    // while still protecting POST endpoints against cross-site form forgery.
    res.set({'Cache-Control': 'no-store', 'Set-Cookie': token + '; Path=/; HttpOnly; SameSite=Lax'});
    res.redirect(303, '/');
  };
  const parse = express.urlencoded({limit: '1kb', extended: false});
  const loginPage = (errorMsg = '') =>
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kai Media Studio</title><style>body{background:#111216;color:#f4f4f5;font:16px system-ui,-apple-system,sans-serif;margin:10vh auto;padding:24px;max-width:380px}h2{margin:0 0 8px}p{color:#a1a1aa;font-size:14px;margin:0 0 18px}.err{background:#451a1a;color:#fecaca;border:1px solid #7f1d1d;padding:10px 12px;border-radius:8px;font-size:14px;margin-bottom:14px}input,button{padding:12px 14px;font:inherit;margin:10px 0;width:100%;box-sizing:border-box;border-radius:10px;border:1px solid #27272a;background:#18181b;color:#fff}button{background:#2dd4bf;color:#042f2e;font-weight:600;border:none;cursor:pointer}</style><h2>Kai Media Studio</h2><p>Scan the QR code in Kai Media Studio on your Mac, or enter the access code below.</p>${errorMsg ? `<div class="err">${errorMsg}</div>` : ''}<form method="post" action="/pair"><label>Access code<input type="text" required name="code" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Enter access code"></label><button>Connect</button></form>`;

  app.use((req, res, next) => {
    const remote = req.socket.localPort !== port;
    const reqHost = (req.headers.host || '').toLowerCase();
    if (!reqHost || (remote ? !validLanHosts.has(reqHost) : !localHosts.has(reqHost))) {
      return res.sendStatus(403);
    }
    res.set({'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY'});
    if (!remote && browser && req.method === 'GET' && req.path === '/browser/' + browser) {
      browser = '';
      return login(res);
    }
    const session = req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(remote ? 'mk_lan=' : 'mk_browser=') && sessions.has(c));
    if (session && Date.now() - sessions.get(session)! < 12 * 3600000) {
      sessions.set(session, Date.now());
      res.locals.browserAccess = true;
      res.locals.remoteAccess = remote;
      return next();
    }
    if (!remote) return next();
    res.set('Cache-Control', 'no-store');
    // Direct one-scan QR auto-pairing URL: http://<lan-ip>:48362/pair/<code>
    if (req.method === 'GET' && req.path.startsWith('/pair/')) {
      const candidate = decodeURIComponent(req.path.slice('/pair/'.length));
      if (codeMatches(candidate, password)) return login(res, true);
      return res.status(403).type('html').send(loginPage('QR link expired or invalid. Scan the latest QR code on your Mac.'));
    }
    if (req.method === 'GET' && req.path === '/') {
      return res.type('html').send(loginPage());
    }
    if (req.method === 'POST' && req.path === '/pair') {
      const origin = (req.headers.origin || '').toLowerCase();
      if (origin && origin !== 'http://' + reqHost) return res.sendStatus(403);
      return parse(req, res, (err) => {
        if (!err && codeMatches(req.body?.code, password)) return login(res, true);
        return res.status(403).type('html').send(loginPage('Incorrect access code. Check Kai Media Studio on your Mac.'));
      });
    }
    // Redirect unauthenticated browser page navigations (not /api/*) to the pairing page instead of raw 403.
    if (req.method === 'GET' && !req.path.startsWith('/api/') && (req.headers.accept || '').includes('text/html')) {
      return res.redirect(303, '/');
    }
    res.sendStatus(403);
  });

  async function control(cmd: string) {
    if (cmd === 'browser') browser = key();
    if (cmd === 'off') stop();
    if (cmd === 'on' && !lan) {
      const customAddr = address ? address() : undefined;
      const found = customAddr ? [customAddr] : listPrivateAddresses();
      const primary = found[0];
      if (!primary) throw Error('No private IPv4 network found');
      const server = createServer(app);
      const bindHost = address ? primary : '0.0.0.0';
      await new Promise<void>((resolve, reject) => server.once('error', reject).listen(48362, bindHost, resolve));
      lan = server;
      addresses = found;
      host = primary + ':48362';
      password = randomBytes(8).toString('hex');
      const hostName = hostname().toLowerCase();
      validLanHosts = new Set([
        ...found.map((ip) => ip.toLowerCase() + ':48362'),
        ...(hostName ? [hostName + ':48362', (hostName.endsWith('.local') ? hostName : hostName + '.local') + ':48362'] : []),
      ]);
    }
    const now = Date.now();
    for (const [k, t] of sessions) if (now - t >= 12 * 3600000) sessions.delete(k);
    return {
      enabled: Boolean(lan),
      host,
      addresses,
      password,
      pairUrl: host && password ? `http://${host}/pair/${password}` : '',
      browser: cmd === 'browser' ? browser : '',
      clients: [...sessions.values()].filter((t) => now - t < 120000).length,
      renders: app.locals.renderCount?.() ?? 0,
    };
  }
  return {
    stop,
    control,
    listen() {
      createInterface({input: process.stdin}).on('line', async (cmd) => {
        const result = await control(cmd).catch((e) => ({error: String(e)}));
        process.stdout.write('MK_CONTROL ' + JSON.stringify(result) + '\n');
      });
    },
  };
}
