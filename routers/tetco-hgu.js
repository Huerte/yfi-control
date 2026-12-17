// Client for the "HGU" XPON ONT web portal (Realtek / boa firmware V2.3.x).
// The portal tracks sessions by client IP (no cookies), and every form POST
// needs the csrftoken embedded in the page that hosts that form.

let BASE = 'http://192.168.1.1';
function setBase(url) {
  const next = String(url).replace(/\/$/, '');
  if (next !== BASE) creds = null; // never send a saved password to a different address
  BASE = next;
}

function fail(code, message, status = 502) {
  return Object.assign(new Error(message), { code, status });
}
const gbk = new TextDecoder('gbk');

let queue = Promise.resolve();
// Run router operations one at a time: the firmware does not like overlapping form posts.
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function request(path, { method = 'GET', form } = {}, depth = 0) {
  let res, text;
  try {
    res = await fetch(BASE + path, {
      method,
      redirect: 'manual',
      headers: form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {},
      body: form ? new URLSearchParams(form).toString() : undefined,
      signal: AbortSignal.timeout(15000),
    });
    text = gbk.decode(await res.arrayBuffer());
  } catch (e) {
    if (e.name === 'TimeoutError') throw fail('ROUTER_SLOW', 'The router did not answer within 15 seconds');
    throw fail('ROUTER_UNREACHABLE', `Could not reach ${BASE}: ${e.cause?.code || e.message}`);
  }
  const location = res.headers.get('location') || '';
  // Follow in-portal redirects (e.g. formWirelessTbl -> wlstatbl.asp), but not to the login page.
  if (res.status >= 300 && res.status < 400 && location && !/login\.asp/i.test(location) && depth < 3) {
    const next = new URL(location, BASE + path);
    if (next.origin === new URL(BASE).origin) return request(next.pathname + next.search, {}, depth + 1);
  }
  return { status: res.status, location, text };
}

function looksLoggedOut(r) {
  return /login\.asp/i.test(r.location) || /formLogin|top\.location\.href\s*=\s*["']\/admin\/login/i.test(r.text);
}

class NotLoggedIn extends Error {
  constructor() { super('Not logged in to the router'); this.code = 'NOT_LOGGED_IN'; }
}

let creds = null; // { username, password } kept in memory only

async function get(path) {
  let r = await request(path);
  if (looksLoggedOut(r)) {
    if (!creds || !(await doLogin(creds.username, creds.password))) throw new NotLoggedIn();
    r = await request(path);
    if (looksLoggedOut(r)) throw new NotLoggedIn();
  }
  return r.text;
}

function token(html) {
  const m = html.match(/name=['"]csrftoken['"]\s+value=['"]([0-9a-f]+)['"]/i);
  if (!m) throw fail('UNSUPPORTED_ROUTER', 'Could not find csrftoken on router page');
  return m[1];
}

async function post(pagePath, action, fields) {
  const page = await get(pagePath);
  const r = await request(action, { method: 'POST', form: { ...fields, csrftoken: token(page) } });
  if (looksLoggedOut(r)) throw new NotLoggedIn();
  const err = r.text.match(/alert\(["']([^"']+)["']\)/);
  if (r.status >= 400) throw new Error(`Router returned HTTP ${r.status}`);
  return { text: r.text, alert: err ? err[1] : null };
}

// ---------- auth ----------
// Checks what is at an address without sending any password.
async function probe(base) {
  try {
    const res = await fetch(base + '/admin/login.asp', { signal: AbortSignal.timeout(4000) });
    const text = gbk.decode(await res.arrayBuffer());
    return { reachable: true, supported: /formLogin|csrftoken/i.test(text) };
  } catch {
    return { reachable: false, supported: false };
  }
}

async function isLoggedIn() {
  const r = await request('/status_device_basic_info.asp');
  return !looksLoggedOut(r) && /Device model/i.test(r.text);
}

async function doLogin(username, password) {
  const page = (await request('/admin/login.asp')).text;
  // The login "verification code" is printed into the page by CreateCode().
  const code = (page.match(/check_code['"]\)\.value\s*=\s*['"]([^'"]*)['"]/) || [])[1] || '';
  await request('/boaform/admin/formLogin', {
    method: 'POST',
    form: {
      username1: username, psd1: password, verification_code: code,
      username, psd: password, sec_lang: '0', loginSelinit: '0', ismobile: '',
      csrftoken: token(page),
    },
  });
  return isLoggedIn();
}

function login(username, password) {
  return serial(async () => {
    const ok = await doLogin(username, password);
    if (ok) creds = { username, password };
    return ok;
  });
}

function logout() {
  return serial(async () => {
    creds = null;
    try {
      const page = await request('/top.asp');
      if (!looksLoggedOut(page)) {
        await request('/boaform/admin/formLogout', { method: 'POST', form: { csrftoken: token(page.text) } });
      }
    } catch { /* ignore */ }
  });
}

// ---------- parsing helpers ----------
const normMac = (m) => String(m || '').toLowerCase().replace(/-/g, ':').trim();
const cell = (s) => s.replace(/<[^>]*>/g, '').trim();

// Parse lines like: arr.push(new it_nr("0", new it("mac", "aa:bb"), new it("n", 5)));
// The firmware uses both `clts.push(...)` and bare `push(...)` inside `with(rules){ ... }`.
function parseItNr(html, arrName) {
  const out = [];
  const withBlock = (html.match(new RegExp(`with\\(${arrName}\\)\\{([\\s\\S]*?)\\n\\}`)) || [])[1] || '';
  const tail = `push\\(new it_nr\\(("(?:[^"\\\\]|\\\\.)*")((?:,\\s*new it\\([^)]*\\))*)\\)\\);`;
  const matches = [
    ...html.matchAll(new RegExp(`\\b${arrName}\\.${tail}`, 'g')),
    ...withBlock.matchAll(new RegExp(`(?:^|\\n)\\s*${tail}`, 'g')),
  ];
  for (const m of matches) {
    const item = { name: JSON.parse(m[1]), _keys: [] };
    for (const kv of m[2].matchAll(/new it\("([^"]*)",\s*("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)\)/g)) {
      item[kv[1]] = kv[2].startsWith('"') ? JSON.parse(kv[2]) : Number(kv[2]);
      item._keys.push(kv[1]);
    }
    out.push(item);
  }
  return out;
}

// Same encoding as the firmware's sji_valenc / it_nr.enc (bencode-like).
const valenc = (v) => (typeof v === 'number' ? `i${v}e` : `${String(v).length}:${v}`);
function encItem(item) {
  let s = 'd' + valenc('name') + valenc(item.name);
  for (const k of item._keys) s += valenc(k) + valenc(item[k]);
  return s + 'e';
}

function cgiFlag(html, key) {
  const m = html.match(new RegExp(`cgi\\.${key}\\s*=\\s*(true|false|1|0)\\b`));
  return m ? (m[1] === 'true' || m[1] === '1') : null;
}

// ---------- reads ----------
async function wifiClients(idx) {
  const html = await get(`/boaform/admin/formWirelessTbl?submit-url=/admin/wlstatbl.asp&wlan_idx=${idx}`);
  const rows = [];
  for (const tr of html.matchAll(/<tr class="tbl_body">([\s\S]*?)<\/tr>/g)) {
    const c = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => cell(x[1]));
    if (c.length >= 5) {
      rows.push({ mac: normMac(c[0]), txPackets: +c[1], rxPackets: +c[2], rate: c[3], rssi: +c[4], powerSaving: c[5], band: idx === 0 ? '5 GHz' : '2.4 GHz' });
    }
  }
  return rows;
}

async function wifiInfo() {
  const html = await get('/status_wlan_info_11n.asp');
  const pick = (name, i) => (html.match(new RegExp(`\\b${name}\\[${i}\\]\\s*=\\s*'?([^';\\n]*)'?;`)) || [])[1];
  return [0, 1].map((i) => ({
    band: i === 0 ? '5 GHz' : '2.4 GHz',
    ssid: pick('ssid_drv', i),
    channel: pick('channel_drv', i),
    hidden: pick('wlanSsidAttr', i) !== 'Visible',
    encrypted: pick('encryptState', i) === 'Enabled',
    enabled: pick('wlanDisabled', i) === '0',
  }));
}

async function deviceInfo() {
  const html = await get('/status_device_basic_info.asp');
  const info = {};
  for (const m of html.matchAll(/<t[hd][^>]*>([^<]+)<\/t[hd]>\s*<td[^>]*>([^<]*)<\/td>/g)) info[cell(m[1])] = cell(m[2]);
  return info;
}

async function macFilter() {
  const html = await get('/secu_macfilter_src.asp');
  return {
    enabled: cgiFlag(html, 'macFilterEnble') === true,
    whitelist: cgiFlag(html, 'macFilterMode') === true, // 'on' = whitelist
    rules: parseItNr(html, 'rules'),
  };
}

function devices() {
  return serial(async () => {
    const eth = await get('/status_ethernet_info.asp');
    const leases = parseItNr(eth, 'clts');
    const ports = [...eth.matchAll(/<tr><td><font size=2>(Port_\d)<\/td><td><font size=2>(\w+)<\/td><td><font size=2>([^<]*)<\/td>/g)]
      .map((m) => ({ port: m[1], state: m[2], speed: m[3] }));
    const wifi = [...(await wifiClients(0)), ...(await wifiClients(1))];
    const filter = await macFilter();
    const blocked = new Set(filter.enabled && !filter.whitelist ? filter.rules.map((r) => normMac(r.mac)) : []);
    const listed = new Set(filter.rules.map((r) => normMac(r.mac)));

    const map = new Map();
    for (const l of leases) {
      const mac = normMac(l.macAddr);
      map.set(mac, { mac, hostname: l.devname, ip: l.ipAddr, leaseSeconds: Number(l.liveTime) });
    }
    for (const w of wifi) {
      const d = map.get(w.mac) || { mac: w.mac };
      Object.assign(d, { wifi: w, online: true });
      map.set(w.mac, d);
    }
    for (const mac of listed) if (!map.has(mac)) map.set(mac, { mac });
    const anyLanUp = ports.some((p) => p.state === 'up');
    for (const d of map.values()) {
      d.blocked = blocked.has(d.mac);
      d.inFilterList = listed.has(d.mac);
      d.connection = d.wifi ? `Wi-Fi ${d.wifi.band}` : (d.ip && anyLanUp) ? 'Wired or offline' : 'Offline';
    }
    return { devices: [...map.values()], ports, filter: { enabled: filter.enabled, whitelist: filter.whitelist, count: filter.rules.length } };
  });
}

// ---------- MAC blocking (blacklist) ----------
const MF_PAGE = '/secu_macfilter_src.asp';
const MF_ACTION = '/boaform/admin/formRteMacFilter';

async function applyMacFilterMode() {
  // Commit active rules via the portal's "Apply Changes" action (bug#0003805 in secu_macfilter_src.asp).
  await post(MF_PAGE, MF_ACTION, {
    macFilterEnble: 'on', macFilterMode: 'off', action: 'mode', bcdata: 'le', 'submit-url': MF_PAGE,
  });
}

function blockMany(macs) {
  return serial(async () => {
    const list = [...new Set((Array.isArray(macs) ? macs : [macs]).map(normMac))];
    if (!list.length) throw new Error('No MAC address provided');
    for (const mac of list) {
      if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) throw new Error(`Invalid MAC address: ${mac}`);
    }
    let f = await macFilter();
    // The router hides the black/whitelist mode while the filter is off, and an
    // empty/short WHITELIST locks every device out (factory reset needed). So the
    // app never switches the filter on blindly: it must already be on, in blacklist mode.
    if (!f.enabled) {
      const e = new Error('MAC filtering is off on the router. Turn it on once in the router portal (Security > MAC Filtering > Enable), choose BlackList, and click Apply Changes.');
      e.code = 'MAC_FILTER_OFF'; e.status = 409; throw e;
    }
    if (f.whitelist) {
      const e = new Error('MAC filtering is in WHITELIST mode on the router. Switch it to BlackList in the router portal first.');
      e.code = 'MAC_FILTER_WHITELIST'; e.status = 409; throw e;
    }
    for (const mac of list) {
      if (!f.rules.some((r) => normMac(r.mac) === mac)) {
        const r = await post('/secu_macfilter_src_add.asp', MF_ACTION, {
          mac: mac.replace(/:/g, '-'), action: 'ad', 'submit-url': MF_PAGE,
        });
        if (r.alert) throw fail('NOT_SAVED', `Router: ${r.alert}`);
      }
    }
    await applyMacFilterMode();
    f = await macFilter();
    for (const mac of list) {
      if (!f.rules.some((r) => normMac(r.mac) === mac)) throw fail('NOT_SAVED', 'Router did not save the rule');
    }
    return f;
  });
}

function block(mac) {
  return blockMany([mac]);
}

function unblockMany(macs) {
  return serial(async () => {
    const set = new Set((Array.isArray(macs) ? macs : [macs]).map(normMac));
    let f = await macFilter();
    const targets = f.rules.filter((r) => set.has(normMac(r.mac)));
    if (targets.length) {
      // Removing rules re-applies blacklist mode, and in whitelist mode a removal cuts devices off.
      if (!f.enabled) throw fail('MAC_FILTER_OFF', 'MAC filtering is off on the router', 409);
      if (f.whitelist) throw fail('MAC_FILTER_WHITELIST', 'MAC filtering is in WHITELIST mode on the router', 409);
      await post(MF_PAGE, MF_ACTION, { action: 'rm', bcdata: 'l' + targets.map(encItem).join('') + 'e', 'submit-url': MF_PAGE });
      await applyMacFilterMode();
      f = await macFilter();
      if (f.rules.some((r) => set.has(normMac(r.mac)))) throw fail('NOT_SAVED', 'Router did not remove the rule');
    }
    return f;
  });
}

function unblock(mac) {
  return unblockMany([mac]);
}

// ---------- URL / website blocking ----------
const URL_PAGE = '/secu_urlfilter_cfg.asp';
async function urlFilterRaw() {
  const html = await get(URL_PAGE);
  return { enabled: cgiFlag(html, 'urlfilterEnble') === true, rules: parseItNr(html, 'rules') };
}
const urlFilter = () => serial(async () => {
  const f = await urlFilterRaw();
  return { enabled: f.enabled, urls: f.rules.map((r) => r.url) };
});

function addUrl(url) {
  return serial(async () => {
    url = String(url || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!url || url.length >= 100 || /\s/.test(url) || url === 'www.') throw fail('BAD_WEBSITE', 'Invalid website address', 400);
    let f = await urlFilterRaw();
    if (!f.rules.some((r) => r.url === url)) {
      const r = await post('/secu_urlfilter_add.asp', '/boaform/admin/formURL', { url, action: 'ad', 'submit-url': URL_PAGE });
      if (r.alert) throw fail('WEBSITE_NOT_SAVED', `Router: ${r.alert}`);
    }
    f = await urlFilterRaw();
    if (!f.rules.some((r) => r.url === url)) throw fail('WEBSITE_NOT_SAVED', 'Router did not save the website');
    if (!f.enabled) {
      await post(URL_PAGE, '/boaform/admin/formURL', { urlfilterEnble: 'on', urlFilterMode: 'off', action: 'sw', bcdata: 'le', 'submit-url': URL_PAGE });
    }
  });
}

function removeUrl(url) {
  return serial(async () => {
    const f = await urlFilterRaw();
    const idx = f.rules.map((r, i) => (r.url === url ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return;
    const bcdata = 'l' + idx.map((i) => `d${valenc('idx')}i${i}ee`).join('') + 'e';
    await post(URL_PAGE, '/boaform/admin/formURL', { action: 'rm', bcdata, 'submit-url': URL_PAGE });
    const after = await urlFilterRaw();
    if (after.enabled && after.rules.length === 0) {
      await post(URL_PAGE, '/boaform/admin/formURL', { urlfilterEnble: 'off', action: 'sw', bcdata: 'le', 'submit-url': URL_PAGE });
    }
  });
}

// ---------- system ----------
const overview = () => serial(async () => ({ device: await deviceInfo(), wifi: await wifiInfo() }));

function reboot() {
  return serial(() => post('/mgm_dev_reboot.asp', '/boaform/admin/formReboot', { 'submit-url': '/mgm_dev_reboot.asp' }));
}

module.exports = {
  getBase: () => BASE, setBase, probe, NotLoggedIn, normMac,
  isLoggedIn: () => serial(isLoggedIn), hasCreds: () => !!creds,
  login, logout, devices, overview, block, unblock, blockMany, unblockMany, macFilter: () => serial(macFilter),
  urlFilter, addUrl, removeUrl, reboot,
  _internal: { post, macFilter, encItem, urlFilterRaw }, // for tests
};
