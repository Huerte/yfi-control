# Development

A local web app for managing the HGU XPON router (`XPON+2GE+2WIFI(FEM)`, firmware V2.3.00) at http://192.168.1.1.

## Run

### Windows Desktop App

Run `dist/YFi-Control-Setup-1.0.0.exe` to install YFi Control with Start Menu and Desktop shortcuts, or run from source:

```powershell
npm install
npm run dev
```

To build the Windows Setup installer (`dist/YFi-Control-Setup-1.0.0.exe`):

```powershell
npm run dist
```

### Local Web Server

```powershell
node server.js
```

Then open http://localhost:8787 and log in with the router admin account. The password is kept in memory only.
Requires Node 18+ and has no runtime dependencies. The server listens on 127.0.0.1 only.

The router address defaults to `192.168.1.1` and can be changed on the sign-in screen or in Settings > Advanced settings.

Environment variables: `ROUTER_URL` (overrides the saved router address, for development), `PORT` (default `8787`), `DATA_DIR` (device names and app settings).

Router-specific code lives in `routers/`. Only the TETCO HGU router (`routers/tetco-hgu.js`) is supported and tested.

### Android app

See [android-app/README.md](../android-app/README.md).

## Releasing

One time: give GitHub the key that signs the APK. This uses the key on your PC, so releases also install over APKs you built yourself. Keep a backup of that file: without it, users must uninstall to update.

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\.android\debug.keystore")) | gh secret set ANDROID_KEYSTORE_BASE64
```

The release workflow checks that the APK is signed with that key and stops before uploading anything if it isn't. If you ever change the key on purpose, update `EXPECTED` in `.github/workflows/release.yml`.

Every time: publish a release with a tag like `v1.0.0`. GitHub Actions builds both apps and attaches `YFi-Control-Setup.exe` and `YFi-Control.apk` to it. Do not mark it as a pre-release, or the download links in the README will skip it.

## Features

- **Devices**: every known device with an Internet on/off switch. You can search, filter, and give devices names (saved in `data/names.json`). IP, MAC and Wi-Fi band are under **More details**.
- **Block / unblock**: uses the router's MAC filter in **blacklist** mode. **One-time setup:** in the router portal, go to Security > MAC Filtering, choose Enable, then choose **BlackList**. The router hides the black/whitelist mode while the filter is off, and whitelist mode with an empty list locks every device out (factory reset needed). So the app never turns the filter on by itself, and it refuses to work in whitelist mode. An empty blacklist blocks nobody, so it's fine to leave the filter on.
- **Self-protection**: the computer running the app is tagged "This computer" and can't be blocked.
- **Website blocking**: the router's URL filter, which applies to every device.
- **Help**: plain-language fixes for common problems, and your WiFi names.
- **Settings**: text size, light or dark colors, and Advanced settings (router address, refresh interval, new-device warning, backup of names, router info, restart, allow all devices, reset).

## Notes

- The portal tracks logins by IP address, so if you're already logged in to 192.168.1.1 in a browser on this PC, the app is too.
- Many phones use a random "private" MAC address per network. If a blocked phone changes its MAC, it appears as a new device.

## License

MIT License. See [LICENSE](../LICENSE).
