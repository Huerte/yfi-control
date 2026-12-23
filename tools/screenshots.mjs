// Makes the pictures in the docs: the Windows window with the phone app in front of it, with made-up data.
// Needs only Node 22+ and Microsoft Edge:   node tools/screenshots.mjs [output folder]
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = process.argv[2] ?? join(root, "docs", "images");
mkdirSync(out, { recursive: true });
// The phone page is the one the Android app really loads.
execFileSync(process.execPath, [join(root, "android-app", "build-web.js")]);

const device = (n, type, nickname, more = {}) => ({
  mac: `02:00:00:00:00:0${n}`, ip: `192.168.1.${10 + n}`, hostname: "", nickname, type,
  online: true, blocked: false, wifi: { band: "5 GHz", rssi: -52, rate: "300" }, ...more,
});
const devices = (phone) => [
  device(1, phone ? "phone" : "laptop", phone ? "My phone" : "My laptop", { isThisComputer: true }),
  device(2, "laptop", "Kuya’s laptop", phone ? {} : { wifi: { band: "2.4 GHz", rssi: -66, rate: "72" } }),
  device(3, "phone", "Mama’s phone"),
  device(4, "phone", "Jun’s phone", { blocked: true, online: false, wifi: null }),
  device(5, "tv", "Living room TV", { online: false, wifi: null }),
];
let shot = { phone: false, theme: "dark" };
const api = {
  "/api/status": () => ({ loggedIn: true, reachable: true, address: "192.168.1.1" }),
  "/api/settings": () => ({
    colorMode: shot.theme, textSize: "normal", refreshSeconds: 0, showOffline: true, showTech: false,
    autoFind: true, warnNew: true, welcomed: true,
  }),
  "/api/devices": () => ({ devices: devices(shot.phone), filter: { enabled: true, whitelist: false }, newMacs: [] }),
  "/api/urls": () => ({ urls: ["facebook.com", "tiktok.com", "instagram.com", "facebook.net", "fbcdn.net", "fbsbx.com", "fb.com", "fb.watch", "cdninstagram.com", "igcdn.com", "tiktokv.com", "tiktokv.us", "tiktokv.eu", "tiktokw.us", "tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com", "ttwstatic.com", "ttlivecdn.com", "byteoversea.com", "ibytedtos.com", "ibyteimg.com", "muscdn.com", "roblox.com"] }),
  "/api/overview": () => ({
    device: {},
    wifi: ["5 GHz", "2.4 GHz"].map((band) => ({ band, ssid: band === "5 GHz" ? "Home WiFi 5G" : "Home WiFi", enabled: true, encrypted: true })),
  }),
};

// Pictures waiting to be put together, served to the page that does it.
const taken = new Map();
let scene = "";
const read = (...p) => readFileSync(join(root, ...p));
const server = createServer((req, res) => {
  const send = (type, body) => res.writeHead(200, { "content-type": type }).end(body);
  const html = "text/html; charset=utf-8";
  if (req.url === "/scene") return send(html, scene);
  if (taken.has(req.url)) return send("image/png", taken.get(req.url));
  if (api[req.url]) return send("application/json", JSON.stringify(api[req.url]()));
  if (req.url === "/") return send(html, shot.phone ? read("android-app", "www", "index.html") : read("public", "index.html"));
  // The phone page's router bridge is left out: this server answers /api itself.
  if (req.url === "/sources.js" || req.url === "/bridge.js") return send("text/javascript", "");
  if (req.url === "/mobile.js") return send("text/javascript", read("android-app", "www", "mobile.js"));
  if (req.url === "/mobile.css") return send("text/css", read("android-app", "www", "mobile.css"));
  res.writeHead(404).end();
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const address = `http://127.0.0.1:${server.address().port}`;

const profile = mkdtempSync(join(tmpdir(), "yfi-shots-"));
const edge = spawn(`${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"]);
const port = await new Promise((resolve) => edge.stderr.on("data", (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) resolve(m[1]); }));
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
const waiting = new Map();
const problems = [];
let id = 0;
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) waiting.get(m.id)?.(m.result);
  else if (m.method === "Runtime.exceptionThrown") problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (expression) => send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
const capture = async () => Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64");

await send("Runtime.enable");
await send("Page.enable");
await send("Emulation.setScrollbarsHidden", { hidden: true });
await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.Capacitor = { Plugins: { App: { addListener() {}, minimizeApp() {} }, RouterNet: {} } };" });

const size = (width, height, scale) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });

/** Takes the same page on the PC and on the phone. */
async function pair(view, theme) {
  for (const phone of [false, true]) {
    shot = { phone, theme };
    await size(...(phone ? [360, 752, 2] : [1040, 680, 1.5]));
    await send("Page.navigate", { url: `${address}/` });
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      await sleep(100);
      ready = (await run(`document.readyState === "complete" && !document.querySelector("#appView")?.hidden`)).result?.value === true;
    }
    if (!ready) throw new Error("The page never finished loading.");
    await run(`go("${view}")`);
    await sleep(600);
    taken.set(`/${phone ? "phone" : "pc"}.png`, await capture());
  }
}

/** A window at the back and a phone in front, at the lower right. */
async function compose(file, theme, { width, height, pc, phone, extra = "" }) {
  const c = theme === "dark"
    ? { back: "radial-gradient(ellipse at 15% 100%, #12325f 0, #0c0f16 62%)", bar: "#2b2b2b", ink: "#f2f2f2", soft: "#a9b4c7", mute: "#7d889b", edge: "#2c3548", status: "#1d201f" }
    : { back: "radial-gradient(ellipse at 15% 100%, #c9dcf7 0, #eef2f8 62%)", bar: "#f3f3f3", ink: "#14171d", soft: "#424b5c", mute: "#667085", edge: "#c3cbd8", status: "#ffffff" };
  const at = (box) => `left:${box.x}px;top:${box.y}px;width:${box.w}px`;
  scene = `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; position: relative; background: ${c.back}; color: ${c.ink}; font-family: "Segoe UI Variable Display", "Segoe UI", sans-serif; }
    .pc, .phone { position: absolute; box-shadow: 0 24px 60px #0007; }
    .pc { border-radius: 10px; overflow: hidden; border: 1px solid ${c.edge}; }
    .bar { display: flex; align-items: center; justify-content: space-between; height: 34px; padding: 0 0 0 12px; background: ${c.bar}; font-size: 13px; }
    .bar span { font-family: "Segoe Fluent Icons", "Segoe MDL2 Assets"; font-size: 10px; letter-spacing: 34px; }
    img { display: block; width: 100%; }
    .phone { border: 7px solid ${c.edge}; border-radius: 30px; overflow: hidden; background: ${c.status}; }
    .status { display: flex; justify-content: space-between; align-items: center; padding: 0 16px; height: 24px; font: 600 11px Roboto, "Segoe UI", sans-serif; }
    .battery { width: 19px; height: 9px; border-radius: 2px; background: ${c.ink}; }
    .title { position: absolute; }
  </style>
  <div class="pc" style="${at(pc)}"><div class="bar">YFi Control<span>&#xE921;&#xE922;&#xE8BB;</span></div><img src="/pc.png"></div>
  <div class="phone" style="${at(phone)}"><div class="status">9:41<i class="battery"></i></div><img src="/phone.png"></div>
  ${extra.replaceAll("{soft}", c.soft).replaceAll("{mute}", c.mute)}`;
  await size(width, height, 1.5);
  await send("Page.navigate", { url: `${address}/scene` });
  await sleep(600);
  writeFileSync(join(out, `${file}.png`), await capture());
}

const feature = { width: 1280, height: 760, pc: { x: 36, y: 40, w: 980 }, phone: { x: 990, y: 172, w: 248 } };
const hero = {
  width: 1280, height: 480, pc: { x: 612, y: 38, w: 580 }, phone: { x: 1052, y: 118, w: 190 },
  extra: `<img src="data:image/png;base64,${read("icon.png").toString("base64")}" style="position:absolute;left:56px;top:140px;width:104px;border-radius:22px">
    <div class="title" style="left:184px;top:122px">
      <div style="font-size:64px;font-weight:700;line-height:1.1;white-space:nowrap">YFi <span style="color:#4f96f5">Control</span></div>
      <div style="font-size:24px;line-height:1.4;color:{soft};margin-top:10px">Your home WiFi,<br>without router menus.</div>
      <div style="font-size:18px;color:{mute};margin-top:18px">Windows &nbsp;·&nbsp; Android phone</div>
    </div>`,
};

await pair("devices", "dark");
await compose("hero", "dark", hero);
await compose("devices", "dark", feature);
for (const view of ["websites", "help", "settings"]) {
  await pair(view, "dark");
  await compose(view, "dark", feature);
}
await pair("devices", "light");
await compose("devices-light", "light", feature);

await send("Browser.close");
server.close();
await new Promise((r) => (edge.exitCode === null ? edge.once("exit", r) : r()));
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Edge may hold it a moment longer */ }
if (problems.length) { console.error(problems.join("\n")); process.exitCode = 1; }
