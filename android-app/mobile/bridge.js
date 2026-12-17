// Runs ../server.js and ../routers/tetco-hgu.js, unmodified, inside the Android WebView.
// build-web.js puts their source into __sources. This file supplies the few Node APIs they use
// and answers the UI's fetch('/api/...') calls in-process. No server, no open port.
(() => {
  const { RouterNet, Preferences } = Capacitor.Plugins;
  const webFetch = window.fetch.bind(window);
  const files = new Map();
  let pending = Promise.resolve();
  let net = { ips: [], gateway: null };
  const persist = (op) => { pending = pending.then(op, op); pending.catch(() => {}); };
  const fs = {
    readFileSync(p) { if (!files.has(p)) throw new Error('ENOENT'); return files.get(p); },
    writeFileSync(p, v) { files.set(p, v); persist(() => Preferences.set({ key: p, value: v })); },
    mkdirSync() {},
    rmSync(p) { files.delete(p); persist(() => Preferences.remove({ key: p })); },
  };

  // Android hides the phone's own MAC. It is learned by matching the phone's WiFi IP
  // against the router's lease table (see learnSelf) and remembered.
  const OWN_KEY = 'data/own.json';
  const ownMacs = () => { try { return JSON.parse(files.get(OWN_KEY)); } catch { return []; } };
  let unsureMacs = [];
  const os = {
    networkInterfaces: () => ({
      wlan: [
        ...net.ips.map((address) => ({ family: 'IPv4', address, internal: false })),
        ...[...ownMacs(), ...unsureMacs].map((mac) => ({ mac })),
      ],
    }),
  };
  const childProcess = {
    execFile(cmd, args, opts, cb) {
      cb(null, net.gateway ? `0.0.0.0  0.0.0.0  ${net.gateway}` : '');
    },
  };

  async function routerFetch(url, opts = {}) {
    const method = opts.method || 'GET';
    const send = () => RouterNet.request({
      url, method, headers: opts.headers || {}, body: opts.body ?? null, timeout: opts.signal?.ms || 15000,
    });
    let r;
    try {
      // A dropped page read is retried once. A POST changes the router, so it is never re-sent.
      r = await send().catch((e) => {
        if (method !== 'GET' || e.code === 'TIMEOUT') throw e;
        return new Promise((ok) => setTimeout(ok, 400)).then(send);
      });
    } catch (e) {
      throw Object.assign(new Error(e.message), { name: e.code === 'TIMEOUT' ? 'TimeoutError' : 'TypeError' });
    }
    const bytes = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0));
    return {
      status: r.status,
      headers: { get: (k) => (k.toLowerCase() === 'location' ? r.location : null) },
      arrayBuffer: async () => bytes.buffer,
    };
  }

  function load(src, scope) {
    const module = { exports: {} };
    const all = { module, ...scope };
    new Function(...Object.keys(all), src)(...Object.values(all));
    return module.exports;
  }
  const router = load(__sources.router, { fetch: routerFetch, AbortSignal: { timeout: (ms) => ({ ms }) } });
  const req = (name) => ({
    fs, os, http: {}, child_process: childProcess,
    path: { join: (...p) => p.join('/') },
    './routers/tetco-hgu': router,
  })[name];
  req.main = null;
  const { routes, applyAddress } = load(
    __sources.server + '\nmodule.exports = { routes, applyAddress };',
    { require: req, process: { env: { DATA_DIR: 'data' } }, __dirname: '.' },
  );

  function learnSelf(devices) {
    const mine = [...new Set(devices.filter((d) => d.ip && net.ips.includes(d.ip)).map((d) => d.mac))];
    // Two leases with our IP means one is stale: protect both, remember neither.
    unsureMacs = mine.length > 1 ? mine : [];
    if (mine.length === 1 && !ownMacs().includes(mine[0])) fs.writeFileSync(OWN_KEY, JSON.stringify([...ownMacs(), mine[0]]));
    return mine;
  }

  // Every device read also learns which device is this phone, before server.js marks "isThisComputer".
  const readDevices = router.devices;
  router.devices = async () => {
    const r = await readDevices();
    learnSelf(r.devices);
    return r;
  };
  const block = routes['POST /api/block'];
  routes['POST /api/block'] = async (b) => {
    // Checked against a fresh read, every time. If we can't tell which device is this phone, block nothing.
    if (!learnSelf((await router.devices()).devices).length) {
      throw Object.assign(new Error(`No router lease matches this phone's address (${net.ips.join(', ') || 'none'})`), { code: 'SELF_UNKNOWN', status: 409 });
    }
    return block(b);
  };

  const ready = (async () => {
    const { keys } = await Preferences.keys();
    for (const key of keys) if (key.startsWith('data/')) files.set(key, (await Preferences.get({ key })).value);
    applyAddress();
  })();

  const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (input, init = {}) => {
    if (typeof input !== 'string' || !input.startsWith('/api/')) return webFetch(input, init);
    await ready;
    const route = routes[`${init.method || 'GET'} ${input}`];
    if (!route) return reply(404, { error: 'Not found' });
    try {
      net = await RouterNet.info();
      const out = await route(init.body ? JSON.parse(init.body) : {});
      await pending;
      return reply(200, out);
    } catch (e) {
      return reply(e.code === 'NOT_LOGGED_IN' ? 401 : e.status || 502, { error: e.message, code: e.code });
    }
  };
})();
