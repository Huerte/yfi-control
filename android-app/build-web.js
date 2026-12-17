// Builds www/ from the desktop app's own files, so both apps share one UI and one router client.
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');
let html = read('../public/index.html');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error(`build-web: "${from}" not found in public/index.html`);
  html = html.replace(from, () => to);
};
html = html
  .replace(/\bthis computer\b/g, 'this phone').replace(/\bThis computer\b/g, 'This phone')
  .replace(/\bthe computer you\b/g, 'the phone you').replace(/\banother computer\b/g, 'another phone')
  .replace(/\bClick\b/g, 'Tap').replace(/(?<![.'])\bclick\b(?!['(])/g, 'tap');
swap("self ? 'laptop' : 'unknown'", "self ? 'phone' : 'unknown'");
swap('content="width=device-width, initial-scale=1"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"');
swap('<html lang="en">', '<html lang="en" data-theme="light">');
swap('</head>', '<link rel="stylesheet" href="mobile.css">\n</head>');
swap('<script>\nconst $ =', '<script src="sources.js"></script>\n<script src="bridge.js"></script>\n<script>\nconst $ =');
swap('</body>', '<script src="mobile.js"></script>\n</body>');
const out = path.join(__dirname, 'www');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'sources.js'), 'window.__sources = ' + JSON.stringify({
  server: read('../server.js'), router: read('../routers/tetco-hgu.js'),
}) + ';\n');
for (const f of ['bridge.js', 'mobile.js', 'mobile.css']) fs.copyFileSync(path.join(__dirname, 'mobile', f), path.join(out, f));
console.log('www/ built');
