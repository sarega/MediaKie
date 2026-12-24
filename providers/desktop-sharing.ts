import { execFileSync } from 'node:child_process';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { hostname, networkInterfaces } from 'node:os';
import { createInterface } from 'node:readline';
import express from 'express';

const PRIVATE_IPV4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
const LAN_PORT = 48362;
const LAN_SESSION_TTL_MS = 7 * 24 * 3600 * 1000; // 7 days
const LAN_SESSION_MAX_AGE_SEC = 7 * 24 * 3600;
const REQUEST_TTL_MS = 3 * 60 * 1000; // 3 minutes

export interface PendingLanRequest {
  id: string;
  label: string;
  ip: string;
  status: 'pending' | 'approved' | 'denied';
  claimToken?: string;
  createdAt: number;
}

export function listPrivateAddresses(): string[] {
  const ranked: Array<{ addr: string; priority: number }> = [];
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
      ranked.push({ addr: a.address, priority });
    }
  }
  return ranked.sort((a, b) => a.priority - b.priority).map((r) => r.addr);
}

function resolveBonjourLocalHost(): string {
  const clean = (raw: string) => raw.trim().replace(/\.local\.?$/i, '').replace(/[^a-zA-Z0-9-]/g, '');
  if (process.platform === 'darwin') {
    try {
      const localName = clean(execFileSync('/usr/sbin/scutil', ['--get', 'LocalHostName'], { encoding: 'utf8', timeout: 800 }));
      if (localName) return `${localName}.local`;
    } catch {
      /* fallback to os.hostname() */
    }
  }
  const h = clean(hostname());
  return h ? `${h}.local` : '';
}

function safeEqual(aStr: string, bStr: string): boolean {
  if (!aStr || !bStr) return false;
  const a = Buffer.from(aStr);
  const b = Buffer.from(bStr);
  return a.length === b.length && timingSafeEqual(a, b);
}

function codeMatches(provided: unknown, expectedHex: string, expectedPin: string): boolean {
  if (typeof provided !== 'string') return false;
  const trimmed = provided.trim().toLowerCase();
  if (expectedHex && safeEqual(trimmed, expectedHex.toLowerCase())) return true;
  const digits = trimmed.replace(/[\s-]+/g, '');
  if (expectedPin && digits.length === expectedPin.length && safeEqual(digits, expectedPin)) return true;
  return false;
}

function summarizeClient(ua: string): string {
  const s = ua || '';
  const browser = /Edg\//i.test(s) ? 'Edge'
    : /Chrome\//i.test(s) && !/Chromium/i.test(s) ? 'Chrome'
      : /Firefox\//i.test(s) ? 'Firefox'
        : /Safari\//i.test(s) ? 'Safari'
          : 'Browser';
  const os = /iPhone/i.test(s) ? 'iPhone'
    : /iPad/i.test(s) ? 'iPad'
      : /Android/i.test(s) ? 'Android'
        : /Macintosh|Mac OS X/i.test(s) ? 'Mac'
          : /Windows/i.test(s) ? 'Windows'
            : 'Device';
  return `${browser} on ${os}`;
}

function normalizeRemoteIp(raw?: string): string {
  if (!raw) return 'LAN';
  return raw.replace(/^::ffff:/i, '');
}

export function sharing(app: express.Express, port: number, address?: () => string | undefined) {
  let lan: Server | undefined, host = '', localHost = '', password = '', pin = '', browser = '';
  let addresses: string[] = [];
  let validLanHosts = new Set<string>();
  const sessions = new Map<string, number>();
  const pendingRequests = new Map<string, PendingLanRequest>();
  const failedAttempts = new Map<string, { count: number; resetAt: number }>();

  const key = () => randomBytes(32).toString('hex');
  const localHosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);

  const pruneRequests = () => {
    const now = Date.now();
    for (const [id, req] of pendingRequests) {
      if (now - req.createdAt > REQUEST_TTL_MS) pendingRequests.delete(id);
    }
  };

  const stop = () => {
    const previous = lan;
    lan = undefined;
    host = localHost = password = pin = '';
    addresses = [];
    validLanHosts.clear();
    pendingRequests.clear();
    failedAttempts.clear();
    for (const k of sessions.keys()) if (k.startsWith('mk_lan=')) sessions.delete(k);
    previous?.close();
    previous?.closeAllConnections();
  };

  const login = (res: express.Response, remote = false) => {
    const token = (remote ? 'mk_lan=' : 'mk_browser=') + key();
    sessions.set(token, Date.now());
    const maxAge = remote ? `; Max-Age=${LAN_SESSION_MAX_AGE_SEC}` : '';
    res.set({ 'Cache-Control': 'no-store', 'Set-Cookie': token + `; Path=/; HttpOnly; SameSite=Lax${maxAge}` });
    res.redirect(303, '/');
  };

  const isAllowedLanHost = (reqHost: string): boolean => {
    if (!reqHost) return false;
    if (validLanHosts.has(reqHost)) return true;
    const suffix = ':' + LAN_PORT;
    if (!reqHost.endsWith(suffix)) return false;
    const hostPart = reqHost.slice(0, -suffix.length);
    // Allow any private IPv4 (handles dynamic Wi-Fi / Ethernet IP changes without 403)
    if (PRIVATE_IPV4.test(hostPart)) {
      validLanHosts.add(reqHost);
      return true;
    }
    // Allow Bonjour .local hostname matching this Mac
    if (hostPart.endsWith('.local') && localHost && hostPart === localHost.toLowerCase()) {
      validLanHosts.add(reqHost);
      return true;
    }
    return false;
  };

  const checkRateLimit = (ip: string): boolean => {
    const now = Date.now();
    const rec = failedAttempts.get(ip);
    if (!rec || now > rec.resetAt) return true;
    return rec.count < 15;
  };

  const recordFailure = (ip: string) => {
    const now = Date.now();
    const rec = failedAttempts.get(ip);
    if (!rec || now > rec.resetAt) failedAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    else rec.count++;
  };

  const parse = express.urlencoded({ limit: '1kb', extended: false });
  const loginPage = (errorMsg = '') =>
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kai Media Studio</title><style>
body{background:#0e0f13;color:#f4f4f5;font:15px system-ui,-apple-system,sans-serif;margin:8vh auto;padding:24px;max-width:400px}
.card{background:#16171d;border:1px solid #27272a;border-radius:16px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.45)}
h2{margin:0 0 6px;font-size:20px;font-weight:600}
p{color:#a1a1aa;font-size:13px;line-height:1.5;margin:0 0 18px}
.err{background:#451a1a;color:#fecaca;border:1px solid #7f1d1d;padding:10px 12px;border-radius:10px;font-size:13px;margin-bottom:14px}
.status{background:#132a27;color:#99f6e4;border:1px solid #115e59;padding:12px;border-radius:10px;font-size:13px;margin-bottom:14px;display:none}
button{padding:12px 14px;font:inherit;width:100%;box-sizing:border-box;border-radius:10px;border:none;cursor:pointer;font-weight:600;transition:opacity .15s}
button:disabled{opacity:.55;cursor:default}
.primary{background:#2dd4bf;color:#042f2e;margin-bottom:6px}
.secondary{background:#27272a;color:#f4f4f5;margin-top:8px}
.divider{display:flex;align-items:center;gap:10px;color:#71717a;font-size:12px;margin:18px 0}
.divider::before,.divider::after{content:"";flex:1;height:1px;background:#27272a}
input{padding:12px 14px;font:20px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.2em;text-align:center;width:100%;box-sizing:border-box;border-radius:10px;border:1px solid #3f3f46;background:#0e0f13;color:#fff}
input:focus{outline:none;border-color:#2dd4bf}
label{display:block;font-size:12px;color:#a1a1aa;margin-bottom:6px}
</style><div class="card"><h2>Kai Media Studio</h2><p>Connect to this Mac on your local network. Click <strong>Request Access</strong> to approve in 1 click on the host Mac, or enter the 6-digit PIN.</p>
${errorMsg ? `<div class="err">${errorMsg}</div>` : ''}
<div id="reqStatus" class="status"></div>
<button id="reqBtn" type="button" class="primary">Request Access from Host Mac</button>
<div class="divider">or enter 6-digit PIN</div>
<form method="post" action="/pair"><label for="code">6-digit PIN (or access code)</label><input id="code" type="text" inputmode="numeric" required name="code" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="123 456" autofocus><button type="submit" class="secondary">Connect with PIN</button></form>
</div><script>
const btn=document.getElementById('reqBtn'),box=document.getElementById('reqStatus');
let poll=null;
btn.onclick=async()=>{
  btn.disabled=true;box.style.display='block';box.textContent='Sending request to Host Mac…';
  try{
    const r=await fetch('/pair-request',{method:'POST'});
    const d=await r.json();
    if(!r.ok)throw new Error(d.error||'Request failed');
    box.textContent='Waiting for approval on Host Mac… Click "Allow" in Kai Media Studio.';
    poll=setInterval(async()=>{
      try{
        const s=await (await fetch('/pair-request/'+encodeURIComponent(d.id))).json();
        if(s.status==='approved'&&s.claimUrl){clearInterval(poll);box.textContent='Approved! Connecting…';location.href=s.claimUrl;}
        else if(s.status==='denied'||s.status==='expired'){clearInterval(poll);btn.disabled=false;box.textContent=s.status==='denied'?'Access denied on Host Mac.':'Request expired. Try again.';}
      }catch{}
    },1200);
  }catch(e){btn.disabled=false;box.textContent=e.message||'Unable to send request.';}
};
</script>`;

  app.use((req, res, next) => {
    const remote = req.socket.localPort !== port;
    const reqHost = (req.headers.host || '').toLowerCase();
    if (!reqHost || (remote ? !isAllowedLanHost(reqHost) : !localHosts.has(reqHost))) {
      return res.sendStatus(403);
    }
    res.set({ 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    if (!remote && browser && req.method === 'GET' && req.path === '/browser/' + browser) {
      browser = '';
      return login(res);
    }
    const session = req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(remote ? 'mk_lan=' : 'mk_browser=') && sessions.has(c));
    const ttl = remote ? LAN_SESSION_TTL_MS : 12 * 3600000;
    if (session && Date.now() - sessions.get(session)! < ttl) {
      sessions.set(session, Date.now());
      res.locals.browserAccess = true;
      res.locals.remoteAccess = remote;
      return next();
    }
    if (!remote) return next();
    res.set('Cache-Control', 'no-store');
    pruneRequests();

    // Direct one-scan QR auto-pairing URL: http://<lan-ip>:48362/pair/<code>
    if (req.method === 'GET' && req.path.startsWith('/pair/')) {
      const candidate = decodeURIComponent(req.path.slice('/pair/'.length));
      if (codeMatches(candidate, password, pin)) return login(res, true);
      return res.status(403).type('html').send(loginPage('QR link expired or invalid. Scan the latest QR code or click Request Access.'));
    }

    // One-click Host Mac approval flow
    if (req.method === 'POST' && req.path === '/pair-request') {
      const origin = (req.headers.origin || '').toLowerCase();
      if (origin && origin !== 'http://' + reqHost) return res.sendStatus(403);
      const id = randomBytes(12).toString('hex');
      const ip = normalizeRemoteIp(req.socket.remoteAddress);
      const label = summarizeClient(String(req.headers['user-agent'] || ''));
      pendingRequests.set(id, { id, label, ip, status: 'pending', createdAt: Date.now() });
      return res.json({ id, status: 'pending' });
    }
    if (req.method === 'GET' && req.path.startsWith('/pair-request/')) {
      const id = req.path.slice('/pair-request/'.length);
      const item = pendingRequests.get(id);
      if (!item) return res.json({ status: 'expired' });
      return res.json({
        status: item.status,
        ...(item.status === 'approved' && item.claimToken ? { claimUrl: '/pair-claim/' + item.claimToken } : {}),
      });
    }
    if (req.method === 'GET' && req.path.startsWith('/pair-claim/')) {
      const token = req.path.slice('/pair-claim/'.length);
      for (const [id, item] of pendingRequests) {
        if (item.status === 'approved' && item.claimToken && safeEqual(token, item.claimToken)) {
          pendingRequests.delete(id);
          return login(res, true);
        }
      }
      return res.status(403).type('html').send(loginPage('Approval link expired. Please click Request Access again.'));
    }

    if (req.method === 'GET' && req.path === '/') {
      return res.type('html').send(loginPage());
    }
    if (req.method === 'POST' && req.path === '/pair') {
      const origin = (req.headers.origin || '').toLowerCase();
      if (origin && origin !== 'http://' + reqHost) return res.sendStatus(403);
      const ip = normalizeRemoteIp(req.socket.remoteAddress);
      if (!checkRateLimit(ip)) {
        return res.status(429).type('html').send(loginPage('Too many wrong attempts. Wait a few minutes or use Request Access.'));
      }
      return parse(req, res, (err) => {
        if (!err && codeMatches(req.body?.code, password, pin)) return login(res, true);
        recordFailure(ip);
        return res.status(403).type('html').send(loginPage('Incorrect PIN or access code. Check Kai Media Studio on your Mac.'));
      });
    }
    // Redirect unauthenticated browser page navigations (not /api/*) to the pairing page instead of raw 403.
    if (req.method === 'GET' && !req.path.startsWith('/api/') && (req.headers.accept || '').includes('text/html')) {
      return res.redirect(303, '/');
    }
    res.sendStatus(403);
  });

  function approve(id: string, allow: boolean) {
    pruneRequests();
    const item = pendingRequests.get(id);
    if (!item || item.status !== 'pending') return { ok: false, error: 'Request expired or already handled.' };
    if (allow) {
      item.status = 'approved';
      item.claimToken = randomBytes(24).toString('hex');
    } else {
      item.status = 'denied';
    }
    return { ok: true, id, status: item.status };
  }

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
      await new Promise<void>((resolve, reject) => server.once('error', reject).listen(LAN_PORT, bindHost, resolve));
      lan = server;
      addresses = found;
      host = primary + ':' + LAN_PORT;
      localHost = resolveBonjourLocalHost();
      password = randomBytes(8).toString('hex');
      pin = String(randomInt(100000, 1000000));
      const hostName = hostname().toLowerCase();
      validLanHosts = new Set([
        ...found.map((ip) => ip.toLowerCase() + ':' + LAN_PORT),
        ...(localHost ? [localHost.toLowerCase() + ':' + LAN_PORT] : []),
        ...(hostName ? [hostName + ':' + LAN_PORT, (hostName.endsWith('.local') ? hostName : hostName + '.local') + ':' + LAN_PORT] : []),
      ]);
    }
    const now = Date.now();
    pruneRequests();
    for (const [k, t] of sessions) {
      const limit = k.startsWith('mk_lan=') ? LAN_SESSION_TTL_MS : 12 * 3600000;
      if (now - t >= limit) sessions.delete(k);
    }
    const pending = [...pendingRequests.values()]
      .filter((r) => r.status === 'pending')
      .map(({ id, label, ip, createdAt }) => ({ id, label, ip, createdAt }));
    return {
      enabled: Boolean(lan),
      host,
      localHost: localHost ? `${localHost}:${LAN_PORT}` : '',
      addresses,
      pin,
      password,
      pairUrl: host && password ? `http://${host}/pair/${password}` : '',
      browser: cmd === 'browser' ? browser : '',
      clients: [...sessions.values()].filter((t) => now - t < 120000).length,
      renders: app.locals.renderCount?.() ?? 0,
      pendingRequests: pending,
    };
  }
  return {
    stop,
    control,
    approve,
    listen() {
      createInterface({ input: process.stdin }).on('line', async (cmd) => {
        const result = await control(cmd).catch((e) => ({ error: String(e) }));
        process.stdout.write('MK_CONTROL ' + JSON.stringify(result) + '\n');
      });
    },
  };
}
