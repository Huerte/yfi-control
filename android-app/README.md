# YFi Control for Android

Same app as the Windows one. The UI (`../public/index.html`), API (`../server.js`) and router client
(`../routers/`) are reused unmodified; this folder only adds the Android parts.

## Install on a phone

1. Copy `YFi-Control.apk` to the phone (USB, Drive, Bluetooth).
2. Open it on the phone. Allow "Install unknown apps" if asked.
3. Connect the phone to your home WiFi, open YFi Control, sign in with the router admin account.

## Build

Needs Node 22+, Android Studio's SDK and JDK 21 or 22.

```powershell
npm install
npm run apk
```

Output: `YFi-Control.apk` (debug-signed, fine for installing yourself; the Play Store needs a release build).

## What is Android-specific

- `mobile/bridge.js`: runs `server.js` in the WebView and answers the UI's `/api/...` calls.
- `mobile/mobile.js`, `mobile/mobile.css`: bottom tabs, back button, backup to file.
- `android/.../RouterNetPlugin.java`: HTTP to the router, bound to WiFi, private addresses only.
- Self-block protection: Android hides the phone's MAC, so the phone finds itself by matching its WiFi IP
  in the router's lease table. If there is no match, the app refuses to block anything.
