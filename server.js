// YFi Control: local web app for the TETCO HGU router.
// Start: node server.js   then open http://localhost:8787
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
// One file per router model in ./routers. They all export the same functions.
const router = require('./routers/tetco-hgu');

const DEFAULT_PORT = Number(process.env.PORT || 8787);
const DEFAULT_HOST = process.env.HOST || '127.0.0.1'; // local only: anyone who can reach this can control the router
const DEFAULT_ROUTER = 'http://192.168.1.1';
let dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');

const readJson = (name) => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8')); } catch { return {}; } };
const writeJson = (name, v) => {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, name), JSON.stringify(v, null, 2));
  } catch (e) {
    throw fail('SAVE_FAILED', e.message, 500);
  }
};
function fail(code, message, status = 400) {
  return Object.assign(new Error(message), { code, status });
}

// ---------- settings ----------
// Kept on disk, not in localStorage: the desktop app gets a new port (= new origin) on every launch.
const DEFAULTS = {
  routerAddress: '', textSize: 'normal', colorMode: 'system', refreshSeconds: 30,
  showTech: false, showOffline: true, autoFind: false, warnNew: false, welcomed: false,
};
const VALID = {
  textSize: (v) => ['normal', 'large', 'xlarge'].includes(v),
  colorMode: (v) => ['light', 'dark', 'system'].includes(v),
  refreshSeconds: (v) => [0, 15, 30, 60].includes(v),
  showTech: (v) => typeof v === 'boolean',
  showOffline: (v) => typeof v === 'boolean',
  autoFind: (v) => typeof v === 'boolean',
  warnNew: (v) => typeof v === 'boolean',
  welcomed: (v) => typeof v === 'boolean',
};
const settings = () => ({ ...DEFAULTS, ...readJson('settings.json') });

// ---------- router address ----------
// The router password is sent to this address, so only home-network addresses are accepted.
function parseAddress(input) {
  const s = String(input || '').trim().replace(/^http:\/\//i, '').replace(/\/+$/, '');
  const m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m || m.slice(1).some((n) => +n > 255)) throw fail('BAD_ADDRESS', `Not an IPv4 address: ${s}`);
  const ip = m.slice(1).map(Number);
  const [a, b] = ip;
  if (!(a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31))) throw fail('PUBLIC_ADDRESS', `Not a private address: ${s}`);
  return ip.join('.');
}

function applyAddress() {
  if (process.env.ROUTER_URL) return router.setBase(process.env.ROUTER_URL); // developer override
  let url = DEFAULT_ROUTER;
  try { if (settings().routerAddress) url = 'http://' + parseAddress(settings().routerAddress); } catch { /* bad saved value */ }
  router.setBase(url);
}
const shownAddress = () => router.getBase().replace(/^https?:\/\//, '');

function defaultGateway() {
  return new Promise((resolve) => {
    execFile('route', ['print', '-4', '0.0.0.0'], { windowsHide: true, timeout: 5000 }, (err, out) => {
      if (err) return resolve(null);
      for (const m of String(out).matchAll(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)/gm)) {
        try { return resolve(parseAddress(m[1])); } catch { /* VPN or public gateway */ }
      }
      resolve(null);
    });
  });
}

async function findRouter() {
  const ip = await defaultGateway();
  if (!ip) throw fail('ROUTER_NOT_FOUND', 'No home-network default gateway', 404);
  return { address: ip, ...(await router.probe('http://' + ip)) };
}

// ---------- this computer ----------
function interfaces() {
  return Object.values(os.networkInterfaces()).flatMap((l) => l || []);
}
function ownMacs() {
  return new Set(interfaces().filter((i) => i.mac && i.mac !== '00:00:00:00:00:00').map((i) => router.normMac(i.mac)));
}
function ownIps() {
  return new Set(interfaces().filter((i) => i.family === 'IPv4').map((i) => i.address));
}

function body(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const MAC_RE = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;
const TYPES = ['phone', 'laptop', 'tv', 'tablet', 'unknown'];
const macList = (b) => (Array.isArray(b.macs) ? b.macs : [b.mac]).map(router.normMac).filter(Boolean);

function setDeviceField(b, key, value) {
  const all = readJson('devices.json');
  for (const mac of macList(b)) {
    const d = { ...all[mac] };
    if (value) d[key] = value; else delete d[key];
    if (Object.keys(d).length) all[mac] = d; else delete all[mac];
  }
  writeJson('devices.json', all);
  return { ok: true };
}

const routes = {
  'GET /api/status': async () => {
    try {
      return { loggedIn: await router.isLoggedIn(), reachable: true, address: shownAddress() };
    } catch (e) {
      if (settings().autoFind && !process.env.ROUTER_URL) {
        const found = await findRouter().catch(() => null);
        if (found?.supported && found.address !== shownAddress()) {
          writeJson('settings.json', { ...settings(), routerAddress: found.address });
          applyAddress();
          return { loggedIn: false, reachable: true, address: shownAddress() };
        }
      }
      const online = interfaces().some((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'));
      return { loggedIn: false, reachable: false, address: shownAddress(), code: online ? e.code : 'COMPUTER_OFFLINE', detail: e.message };
    }
  },
  'POST /api/login': async (b) => {
    if (!b.username || !b.password) throw fail('EMPTY_FIELDS', 'Username and password required');
    const ok = await router.login(b.username, b.password);
    if (!ok) throw fail('LOGIN_FAILED', 'The router did not accept the login', 403);
    return { ok };
  },
  'POST /api/logout': async () => { await router.logout(); return { ok: true }; },

  'GET /api/settings': async () => settings(),
  'POST /api/settings': async (b) => {
    const next = settings();
    for (const [k, v] of Object.entries(b)) if (VALID[k]?.(v)) next[k] = v;
    writeJson('settings.json', next);
    return next;
  },
  'POST /api/router/test': async (b) => {
    const address = parseAddress(b.address);
    return { address, ...(await router.probe('http://' + address)) };
  },
  'POST /api/router/find': () => findRouter(),
  'POST /api/router/address': async (b) => {
    const address = parseAddress(b.address);
    writeJson('settings.json', { ...settings(), routerAddress: address });
    applyAddress();
    return { address: shownAddress() };
  },

  'GET /api/overview': () => router.overview(),
  'GET /api/devices': async () => {
    const r = await router.devices();
    const names = readJson('names.json'); const extra = readJson('devices.json');
    const mine = ownMacs(); const ips = ownIps();
    // A stopped device loses its lease, and its hostname with it. The UI needs that name to
    // recognise the same phone when it joins the other WiFi band with another MAC.
    const hosts = readJson('hosts.json'); let hostsChanged = false;
    for (const d of r.devices) {
      if (!d.hostname) d.hostname = hosts[d.mac] || '';
      else if (hosts[d.mac] !== d.hostname) { hosts[d.mac] = d.hostname; hostsChanged = true; }
      d.nickname = names[d.mac] || '';
      d.type = extra[d.mac]?.type || '';
      d.split = !!extra[d.mac]?.split;
      d.isThisComputer = mine.has(d.mac) || !!(d.ip && ips.has(d.ip));
    }
    if (hostsChanged) writeJson('hosts.json', hosts);
    // Remember which devices have been seen, for "Warn me about new devices".
    const known = readJson('known.json');
    const macs = r.devices.map((d) => d.mac);
    r.newMacs = known.macs ? macs.filter((m) => !known.macs.includes(m)) : [];
    if (!known.macs || r.newMacs.length) writeJson('known.json', { macs: [...new Set([...(known.macs || []), ...macs])] });
    return r;
  },
  'POST /api/block': async (b) => {
    const macs = macList(b);
    const mine = ownMacs();
    if (macs.some((m) => mine.has(m))) throw fail('OWN_COMPUTER', 'Refusing to block this computer', 409);
    await router.blockMany(macs);
    return { ok: true };
  },
  'POST /api/unblock': async (b) => {
    await router.unblockMany(macList(b));
    return { ok: true };
  },
  'POST /api/allow-all': async () => {
    const f = await router.macFilter();
    if (f.rules.length) await router.unblockMany(f.rules.map((r) => r.mac));
    return { ok: true };
  },
  'POST /api/name': async (b) => {
    const n = readJson('names.json');
    const clean = b.name && String(b.name).trim() ? String(b.name).trim().slice(0, 60) : '';
    for (const mac of macList(b)) {
      if (clean) n[mac] = clean; else delete n[mac];
    }
    writeJson('names.json', n);
    return { ok: true };
  },
  'POST /api/type': async (b) => setDeviceField(b, 'type', TYPES.includes(b.type) ? b.type : ''),
  'POST /api/split': async (b) => setDeviceField(b, 'split', !!b.split),

  'GET /api/backup': async () => ({ app: 'yfi-control', names: readJson('names.json'), devices: readJson('devices.json') }),
  'POST /api/restore': async (b) => {
    if (b.app !== 'yfi-control' || !b.names || typeof b.names !== 'object') throw fail('BAD_FILE', 'Not a YFi Control backup');
    const names = readJson('names.json'); const devices = readJson('devices.json');
    for (const [k, v] of Object.entries(b.names)) {
      const mac = router.normMac(k);
      if (MAC_RE.test(mac) && typeof v === 'string' && v.trim()) names[mac] = v.trim().slice(0, 60);
    }
    for (const [k, v] of Object.entries(b.devices || {})) {
      const mac = router.normMac(k);
      if (!MAC_RE.test(mac) || !v || typeof v !== 'object') continue;
      const d = {};
      if (TYPES.includes(v.type)) d.type = v.type;
      if (v.split === true) d.split = true;
      if (Object.keys(d).length) devices[mac] = d;
    }
    writeJson('names.json', names); writeJson('devices.json', devices);
    return { ok: true };
  },
  'POST /api/reset': async () => {
    for (const f of ['names.json', 'devices.json', 'hosts.json', 'known.json', 'settings.json']) fs.rmSync(path.join(dataDir, f), { force: true });
    await router.logout();
    applyAddress();
    return { ok: true };
  },

  'GET /api/urls': () => router.urlFilter(),
  'POST /api/urls/add': async (b) => {
    await router.addUrls(Array.isArray(b.urls) ? b.urls : [b.url]);
    return router.urlFilter();
  },
  'POST /api/urls/remove': async (b) => {
    await router.removeUrls(Array.isArray(b.urls) ? b.urls : [b.url]);
    return router.urlFilter();
  },
  'POST /api/wifi/name': (b) => router.setWifiName(b.band, b.name),
  'POST /api/wifi/password': (b) => router.setWifiPassword(b.band, b.password),
  'POST /api/wifi/check': (b) => router.checkWifi(b.band, { name: b.name, password: b.password }),
  'POST /api/reboot': async () => { await router.reboot(); return { ok: true }; },
};

function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const key = `${req.method} ${url.pathname}`;
    if (routes[key]) {
      // basic CSRF guard: only accept API writes from this app's own pages
      if (req.method === 'POST' && req.headers['x-app'] !== 'yfi-control') return send(res, 403, { error: 'Forbidden' });
      try {
        const b = req.method === 'POST' ? await body(req) : {};
        send(res, 200, await routes[key](b));
      } catch (e) {
        const code = e.code === 'NOT_LOGGED_IN' ? 401 : e.status || 502;
        send(res, code, { error: e.message, code: e.code });
      }
      return;
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      // The saved theme and text size go into the HTML itself, so the first paint is already right.
      const s = settings();
      const theme = VALID.colorMode(s.colorMode) ? s.colorMode : DEFAULTS.colorMode;
      const text = VALID.textSize(s.textSize) ? s.textSize : DEFAULTS.textSize;
      const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
      return res.end(html.replace('<html lang="en">', `<html lang="en" data-theme="${theme}" data-text="${text}">`));
    }
    res.writeHead(404); res.end('Not found');
  });
}

function startServer(options = {}) {
  if (options.dataDir) dataDir = options.dataDir;
  applyAddress();
  const port = options.port ?? DEFAULT_PORT;
  const host = options.host || DEFAULT_HOST;
  const server = createServer();
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      const addr = server.address();
      resolve({ server, port: addr.port, host: addr.address });
    });
  });
}

if (require.main === module) {
  startServer()
    .then(({ port }) => console.log(`YFi Control running at http://localhost:${port}  (router: ${router.getBase()})`))
    .catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { startServer };
