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

// Normalises what a person typed into the bare host the router matches on.
function cleanUrl(url) {
  const u = String(url || '').trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '').replace(/[/?#:].*$/, '').replace(/^www\./, '').replace(/\.$/, '');
  if (!u || u.length >= 100 || !/^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(u)) throw fail('BAD_WEBSITE', `Invalid website address: ${url}`, 400);
  return u;
}

// "Apply Changes": the router saves added/removed rules to its config but only loads
// them into the live filter on this action, so it is sent after every change.
const applyUrlFilter = () => post(URL_PAGE, '/boaform/admin/formURL', { urlfilterEnble: 'on', urlFilterMode: 'off', action: 'sw', bcdata: 'le', 'submit-url': URL_PAGE });
const disableUrlFilter = () => post(URL_PAGE, '/boaform/admin/formURL', { urlfilterEnble: 'off', action: 'sw', bcdata: 'le', 'submit-url': URL_PAGE });

async function removeRules(urls) {
  const set = new Set(urls);
  const f = await urlFilterRaw();
  const idx = f.rules.map((r, i) => (set.has(r.url) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return f;
  const bcdata = 'l' + idx.map((i) => `d${valenc('idx')}i${i}ee`).join('') + 'e';
  await post(URL_PAGE, '/boaform/admin/formURL', { action: 'rm', bcdata, 'submit-url': URL_PAGE });
  return urlFilterRaw();
}

// All or nothing: either every website is saved and live, or the ones added by this
// call are taken back out, so a category is never left half stopped.
function addUrls(urls) {
  return serial(async () => {
    const list = [...new Set((Array.isArray(urls) ? urls : [urls]).map(cleanUrl))];
    if (!list.length) throw fail('BAD_WEBSITE', 'No website given', 400);
    const before = await urlFilterRaw();
    const missing = list.filter((u) => !before.rules.some((r) => r.url === u));
    const added = [];
    try {
      for (const url of missing) {
        const r = await post('/secu_urlfilter_add.asp', '/boaform/admin/formURL', { url, action: 'ad', 'submit-url': URL_PAGE });
        if (r.alert) throw fail('WEBSITE_NOT_SAVED', `Router refused ${url}: ${r.alert}${added.length || before.rules.length ? ` (it already holds ${before.rules.length + added.length} websites; it may be full)` : ''}`);
        added.push(url);
      }
      let f = await urlFilterRaw();
      const lost = list.filter((u) => !f.rules.some((r) => r.url === u));
      if (lost.length) throw fail('WEBSITE_NOT_SAVED', `Router did not save: ${lost.join(', ')}`);
      await applyUrlFilter();
      f = await urlFilterRaw();
      if (!f.enabled) throw fail('WEBSITE_NOT_SAVED', 'Router did not switch website blocking on');
      if (list.some((u) => !f.rules.some((r) => r.url === u))) throw fail('WEBSITE_NOT_SAVED', 'Router lost websites after applying');
    } catch (e) {
      if (added.length) {
        try {
          const after = await removeRules(added);
          if (after.rules.length) await applyUrlFilter(); else await disableUrlFilter();
        } catch { /* keep the original error; the list shown is re-read from the router */ }
      }
      throw e;
    }
  });
}

function removeUrls(urls) {
  return serial(async () => {
    const list = [...new Set((Array.isArray(urls) ? urls : [urls]).map((u) => String(u || '').trim().toLowerCase()).filter(Boolean))];
    const after = await removeRules(list);
    const left = list.filter((u) => after.rules.some((r) => r.url === u));
    if (left.length) throw fail('WEBSITE_NOT_SAVED', `Router did not remove: ${left.join(', ')}`);
    if (after.rules.length === 0) { if (after.enabled) await disableUrlFilter(); } else await applyUrlFilter();
  });
}

const addUrl = (url) => addUrls([url]);
const removeUrl = (url) => removeUrls([url]);

// ---------- WiFi name and password ----------
// The router's WLAN pages fill their forms with JavaScript, so this rebuilds exactly what
// the page's own "Apply Changes" button posts (checked against the real page in a browser
// for both bands), changing only the name or the password. Each page's set of fields is
// checked first: if the firmware differs at all, nothing is sent.
const WLAN_IDX = { '5 GHz': 0, '2.4 GHz': 1 }; // same order as wifiInfo()
const BASIC_FIELDS = 'wlanDisabled band mode ssid wlHide wl_access wl_wmm_func powerincrease powersaving chanwid ctlband chan txpower wl_limitstanum wl_stanum regdomain_demo submit-url basicrates operrates wlan_idx Band2G5GSupport wlanBand2G5GSelect dfs_enable regDomain csrftoken';
const WPA_FIELDS = 'wlanDisabled isNmode wpaSSID security_method use1x auth_type wepEnabled length0 format0 key0 wpaAuth dotIEEE80211W sha256 ciphersuite_t ciphersuite_a wpa2ciphersuite_t wpa2ciphersuite_a gk_rekey pskFormat pskValue wapiAuth wapiPskFormat wapiPskValue wepKeyLen radiusIP radiusPort radiusPass uselocalAS wapiASIP wlan_idx submit-url csrftoken';
// Characters the router's own page accepts in a WiFi password (checkString2 in share.js).
const PSK_OK = /^[0-9A-Za-z.:\-_ /@!~#$%^&*()+=?\\|{}\[\];'",<>\x60]+$/;

function attrs(tag) {
  const a = {};
  for (const m of tag.matchAll(/([\w-]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) a[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  return a;
}

// The named controls of one form, as written in the HTML (before the page's scripts run).
function formControls(html, action) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, '');
  const start = clean.search(new RegExp(`<form[^>]*action="?${action}`, 'i'));
  if (start < 0) throw fail('UNSUPPORTED_ROUTER', `This router has no ${action} form`);
  const form = clean.slice(start, clean.indexOf('</form>', start));
  const controls = [];
  for (const m of form.matchAll(/<input\b([^>]*)>|<select\b([^>]*)>([\s\S]*?)<\/select>/gi)) {
    const isSelect = m[1] === undefined;
    const a = attrs(isSelect ? m[2] : m[1]);
    if (!a.name) continue;
    const c = { tag: isSelect ? 'select' : 'input', type: (a.type || 'text').toLowerCase(), name: a.name, value: a.value ?? '', checked: 'checked' in a };
    if (isSelect) {
      c.type = 'select';
      c.options = [...m[3].matchAll(/<option\b([^>]*)>([^<]*)/gi)].map((o) => { const oa = attrs(o[1]); return { value: oa.value ?? o[2].trim(), text: o[2].trim(), selected: 'selected' in oa }; });
      c.value = (c.options.find((o) => o.selected) || c.options[0] || { value: '' }).value;
    }
    if (['button', 'submit', 'reset'].includes(c.type)) continue;
    controls.push(c);
  }
  return { form, controls };
}

function sameFields(controls, expected) {
  const got = [...new Set(controls.map((c) => c.name))].sort().join(' ');
  if (got !== expected.split(' ').sort().join(' ')) throw fail('UNSUPPORTED_ROUTER', 'The router WiFi page is not the version this app was made for, so nothing was changed. Use the router page instead.');
}

async function wlanPage(idx, page) {
  await get(`/boaform/formWlanRedirect?redirect-url=/${page}&wlan_idx=${idx}`); // picks the band for this session
  const html = await get('/' + page);
  if (!new RegExp(`name="?wlan_idx"?\\s+value="?${idx}\\b`).test(html)) throw fail('UNSUPPORTED_ROUTER', 'The router opened the wrong WiFi band');
  return html;
}

// Fields wlbasic.asp posts, after its startup script and saveChanges() have run.
function basicPost(html, idx, ssid) {
  const { form, controls } = formControls(html, '/boaform/admin/formWlanSetup');
  sameFields(controls, BASIC_FIELDS);
  const by = Object.fromEntries(controls.map((c) => [c.name, c]));
  // The startup script inside the form: document.wlanSetup.X.value = V / .selectedIndex = N
  for (const m of form.matchAll(/document\.wlanSetup\.(\w+)\.(value|selectedIndex)\s*=\s*([^;\n]+);/g)) {
    const c = by[m[1]];
    if (!c) continue;
    const v = m[3].trim().replace(/^["']|["']$/g, '');
    if (m[2] === 'value') c.value = v;
    else if (c.options?.[+v]) c.value = c.options[+v].value;
  }
  const chan = (html.match(/\bdefaultChan\s*=\s*(\d+)/) || [])[1];
  if (by.wlanDisabled.checked) throw fail('WIFI_OFF', 'This WiFi is turned off on the router', 409);
  if (chan === undefined || !by.band.options.some((o) => o.value === by.band.value)) throw fail('UNSUPPORTED_ROUTER', 'Could not read the current WiFi band settings');
  by.chan.value = chan;
  const bandText = by.band.options.find((o) => o.value === by.band.value).text;
  by.Band2G5GSupport.value = bandText.startsWith('2') ? '1' : '2';
  // basicrates/operrates, as saveChanges() computes them
  const band = parseInt(by.band.value, 10) + 1;
  const wifiTest = (html.match(/\bWiFiTest\s*=\s*(\d+)/) || [])[1] === '1';
  let basic = 0, oper = 0;
  if (band & 1) { basic |= 0xf; oper |= 0xf; }
  if ((band & 2) || (band & 4)) { oper |= 0xff0; if (!(band & 1)) basic = wifiTest ? 0x15f : 0x1f0; }
  if (band & 8) { if (!(band & 3)) oper |= 0xfff; basic = (band & 1) ? 0xf : (band & 2) ? 0x1f0 : 0xf; }
  oper |= basic;
  by.basicrates.value = String(basic);
  by.operrates.value = String(oper);
  // The page disables Control Sideband at 20 MHz or on Auto channel; disabled fields are not sent.
  const widthIdx = by.chanwid.options.findIndex((o) => o.value === by.chanwid.value);
  const skip = new Set(['csrftoken']);
  if (widthIdx <= 0 || chan === '0') skip.add('ctlband');
  by.ssid.value = ssid;
  const out = {};
  for (const c of controls) {
    if (skip.has(c.name) || (c.type === 'checkbox' && !c.checked)) continue;
    out[c.name] = c.value;
  }
  out.save = 'Apply Changes';
  return out;
}

// Fields wlwpa.asp posts for its main network (SSIDSelected(0) -> postSecurity), with a new password.
function wpaPost(html, idx, password) {
  const { controls } = formControls(html, '/boaform/admin/formWlEncrypt');
  sameFields(controls, WPA_FIELDS);
  const html0 = (name) => controls.find((c) => c.name === name && c.type !== 'radio');
  const v = (name) => {
    const m = html.match(new RegExp(`\\b_${name}\\[0\\]\\s*=\\s*("([^"]*)"|'([^']*)'|(-?\\d+))\\s*;`));
    if (!m) throw fail('UNSUPPORTED_ROUTER', `Could not read ${name} from the router`);
    return m[2] ?? m[3] ?? m[4];
  };
  const encrypt = +v('encrypt'), enable1x = +v('enable1X'), wpaAuth = +v('wpaAuth'), pskFormat = +v('wpaPSKFormat');
  if (![2, 4, 6].includes(encrypt) || enable1x !== 0 || wpaAuth !== 2 || pskFormat !== 0) {
    throw fail('WIFI_SECURITY_UNSUPPORTED', 'This WiFi does not use a normal WPA/WPA2 password, so the app will not change it', 409);
  }
  const rsPass = v('rsPassword');
  if (/\\/.test(rsPass)) throw fail('UNSUPPORTED_ROUTER', 'Unexpected RADIUS settings');
  const wepLen = +v('wepLen'), wepFormat = +v('wepKeyFormat'), uC = +v('uCipher'), u2 = +v('wpa2uCipher');
  const length0 = wepLen === 0 ? 1 : wepLen;
  const out = {
    wlanDisabled: html0('wlanDisabled').value,
    isNmode: v('wlan_isNmode'),
    wpaSSID: '0',
    security_method: String(encrypt),
    auth_type: ['open', 'shared', 'both'][+v('wepAuth')],
    wepEnabled: html0('wepEnabled').value,
    length0: String(length0),
    format0: String(wepFormat + 1),
    key0: '*'.repeat([[5, 10], [13, 26]][length0 - 1]?.[wepFormat] ?? 5),
    wpaAuth: 'psk',
    dotIEEE80211W: v('dotIEEE80211W'),
    sha256: v('sha256'),
  };
  if (out.wlanDisabled === 'ON') throw fail('WIFI_OFF', 'This WiFi is turned off on the router', 409);
  if (uC & 1) out.ciphersuite_t = '1';
  if (uC & 2) out.ciphersuite_a = '1';
  if (u2 & 1) out.wpa2ciphersuite_t = '1';
  if (u2 & 2) out.wpa2ciphersuite_a = '1';
  Object.assign(out, {
    gk_rekey: v('wpaGroupRekeyTime'),
    pskFormat: '0',
    pskValue: password,
    wapiPskFormat: html0('wapiPskFormat').value,
    wapiPskValue: html0('wapiPskValue').value,
    wepKeyLen: length0 === 1 ? 'wep64' : 'wep128',
    radiusIP: v('rsIpAddr'),
    radiusPort: v('rsPort'),
    radiusPass: rsPass,
    wapiASIP: html0('wapiASIP').value,
    wlan_idx: String(idx),
    'submit-url': html0('submit-url').value,
    save: 'Apply Changes',
  });
  if (!out.auth_type) throw fail('UNSUPPORTED_ROUTER', 'Unexpected WEP settings');
  return out;
}

function bandIdx(band) {
  const idx = WLAN_IDX[band];
  if (idx === undefined) throw fail('BAD_WIFI', 'Unknown WiFi band', 400);
  return idx;
}

// Sends one WiFi change. Devices on that WiFi (maybe this one) drop off while the router
// restarts it, so a lost answer is not an error: the caller checks again after reconnecting.
async function sendWifiChange(page, action, fields) {
  try {
    const page0 = await get(page);
    const r = await request(action, { method: 'POST', form: { ...fields, csrftoken: token(page0) } });
    if (looksLoggedOut(r)) throw new NotLoggedIn();
    if (r.status >= 400) throw fail('WIFI_NOT_SAVED', `Router returned HTTP ${r.status}`);
    return { answered: true, alert: (r.text.match(/alert\(["']([^"']+)["']\)/) || [])[1] || null };
  } catch (e) {
    if (e.code === 'ROUTER_UNREACHABLE' || e.code === 'ROUTER_SLOW') return { answered: false };
    throw e;
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function setWifiName(band, name) {
  return serial(async () => {
    const idx = bandIdx(band);
    const ssid = String(name ?? '');
    if (!ssid.trim() || ssid !== ssid.trim()) throw fail('BAD_WIFI_NAME', 'The WiFi name is empty or starts or ends with a space', 400);
    if (!/^[\x20-\x7e]{1,32}$/.test(ssid)) throw fail('BAD_WIFI_NAME', 'Use 1 to 32 letters, numbers or common symbols', 400);
    const html = await wlanPage(idx, 'wlbasic.asp');
    const fields = basicPost(html, idx, ssid);
    const r = await sendWifiChange('/wlbasic.asp', '/boaform/admin/formWlanSetup', fields);
    if (!r.answered) return { band, verified: false };
    for (let i = 0; i < 3; i++) {
      await wait(1500);
      try {
        if ((await wifiInfo())[idx].ssid === ssid) return { band, verified: true };
      } catch (e) { if (e.code === 'ROUTER_UNREACHABLE' || e.code === 'ROUTER_SLOW') return { band, verified: false }; throw e; }
    }
    throw fail('WIFI_NOT_SAVED', r.alert ? `Router: ${r.alert}` : 'The router did not keep the new WiFi name');
  });
}

function setWifiPassword(band, password) {
  return serial(async () => {
    const idx = bandIdx(band);
    const psk = String(password ?? '');
    if (psk.length < 8 || psk.length > 63) throw fail('BAD_WIFI_PASSWORD', 'The password must be 8 to 63 characters', 400);
    if (!PSK_OK.test(psk)) throw fail('BAD_WIFI_PASSWORD', 'The password has a character the router does not accept', 400);
    const html = await wlanPage(idx, 'wlwpa.asp');
    const fields = wpaPost(html, idx, psk);
    const r = await sendWifiChange('/wlwpa.asp', '/boaform/admin/formWlEncrypt', fields);
    if (!r.answered) return { band, verified: false };
    return { band, verified: await checkWifiPassword(idx, psk, r.alert) };
  });
}

async function checkWifiPassword(idx, psk, alert) {
  for (let i = 0; i < 3; i++) {
    await wait(1500);
    let html;
    try { html = await wlanPage(idx, 'wlwpa.asp'); } catch (e) { if (e.code === 'ROUTER_UNREACHABLE' || e.code === 'ROUTER_SLOW') return false; throw e; }
    const saved = (html.match(/\b_wpaPSK\[0\]\s*=\s*"([^"]*)"/) || [])[1];
    if (saved === psk) return true;
    if (saved !== undefined && /^\*+$/.test(saved)) return false; // router hides it: can't confirm from here
  }
  throw fail('WIFI_NOT_SAVED', alert ? `Router: ${alert}` : 'The router did not keep the new WiFi password');
}

// After the person reconnects: is the WiFi now what we asked for?
function checkWifi(band, { name, password } = {}) {
  return serial(async () => {
    const idx = bandIdx(band);
    const info = (await wifiInfo())[idx];
    const nameOk = name === undefined ? null : info.ssid === name;
    let passwordOk = null;
    if (password !== undefined) {
      const saved = ((await wlanPage(idx, 'wlwpa.asp')).match(/\b_wpaPSK\[0\]\s*=\s*"([^"]*)"/) || [])[1];
      passwordOk = saved === undefined || /^\*+$/.test(saved) ? null : saved === String(password);
    }
    return { band, ssid: info.ssid, nameOk, passwordOk };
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
  urlFilter, addUrl, removeUrl, addUrls, removeUrls, setWifiName, setWifiPassword, checkWifi, reboot,
  _internal: { post, macFilter, encItem, urlFilterRaw, basicPost, wpaPost }, // for tests
};
