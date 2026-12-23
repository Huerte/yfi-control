# Contributing

Thanks for helping with YFi Control. Bug reports, ideas, docs fixes and code are all welcome.

Security problems, and anything that could lock people out of their router, go through [SECURITY.md](SECURITY.md).

## Project layout

```
server.js          the local API the window talks to
routers/           one file per router model. tetco-hgu.js is the only one so far
public/index.html  the window (plain HTML, CSS and JavaScript, no build step)
electron/          the Windows app
android-app/       the Android app. See android-app/README.md
tools/             screenshots.mjs makes the pictures in the docs, with made-up data
docs/              guides for people who use YFi Control
```

## Running from source

You need Node 18 or newer. The release workflow uses Node 22.

```powershell
npm install
npm run dev       # the Windows app
node server.js    # or in a browser: http://localhost:8787
npm run dist      # the installer, in dist\
```

The server listens on `127.0.0.1` only. Environment variables: `ROUTER_URL` (overrides the saved router address), `PORT` (default `8787`), `DATA_DIR` (device names and app settings).

Pictures, after a change in `public/index.html` or `android-app/mobile` (needs Node 22 and Microsoft Edge). Without a folder name it updates `docs/images`, where each picture is the PC window with the phone in front:

```powershell
node tools/screenshots.mjs
```

The Android app: see [android-app/README.md](android-app/README.md).

## The router

The HGU XPON router (`XPON+2GE+2WIFI(FEM)`, firmware V2.3.00) has no API, so the app reads and posts its web pages. It tracks logins by IP address: if a browser on the same PC is signed in, the app is too.

## Rules that keep people connected

- Never switch the MAC filter on from the app, and refuse to work in whitelist mode. An empty whitelist locks every device out.
- Never block the computer or phone running the app. If it can't be identified, block nothing.
- A WiFi change is sent only when the router's page has exactly the expected fields.
- A change counts only after the router has been read again.

## Stopping a phone on both bands

Phones use a different private MAC for each WiFi name, and the router filters by MAC. On each refresh, `followStopped` in `public/index.html` finds a stopped device that came back with a new MAC (same nickname or hostname) and blocks that one too. `server.js` remembers hostnames in `hosts.json`, because a blocked device loses its lease.

## Making a release (for me)

One time, give GitHub the key that signs the APK. Keep a backup: without it, users must uninstall to update.

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\.android\debug.keystore")) | gh secret set ANDROID_KEYSTORE_BASE64
```

The workflow stops if the APK is not signed with that key. If you change the key on purpose, update `EXPECTED` in `.github/workflows/release.yml`.

Every time:

1. Add the date and notes in [CHANGELOG.md](CHANGELOG.md).
2. Publish a release with a tag like `v1.2.0`. Do not mark it as a pre-release, or the download links will skip it.
3. When the [Actions run](https://github.com/Huerte/yfi-control/actions) is green, the release has `YFi-Control-Setup.exe` and `YFi-Control.apk`.

## Pull requests

1. Fork the repo and create a branch.
2. Keep the change small and focused on one thing.
3. Test it, and open a pull request that says what changed and why.

In the app and the docs, write for people who are **not technical** and whose first language is **not English**.

## License

By contributing you agree that your work is released under the [MIT License](LICENSE).
