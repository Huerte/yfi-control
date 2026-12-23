# Security

## Supported versions

I only fix the latest release.

## What to know

- Your router password is kept in memory only. It is never saved to disk.
- The router only speaks plain `http`, so the password travels unencrypted on your home network, the same as with the router page. The app sends it only to private home-network addresses.
- The Windows app's local server listens on `127.0.0.1`, so other computers cannot reach it. Other programs on the same PC can.
- The app sends nothing over the internet. Links you press open in your browser.
- Device names, device hostnames and settings stay on your device (on Windows, in `%APPDATA%\yfi-control\data`). They are not encrypted.
- The Windows installer is not code-signed, and the APK is signed with a debug key. Download them only from the [releases page](https://github.com/Huerte/yfi-control/releases).
- Stopping a device by its ID is not strong security. Someone who knows your WiFi password can change their ID. To keep a stranger out, change the password.

## Reporting a problem

Please do not open a public issue for a security problem, or for a way YFi Control could lock people out. Use "Report a vulnerability" in the Security tab of the GitHub repository. If that is not available, message me, [@Huerte](https://github.com/Huerte), on GitHub.

Include what you found, how to reproduce it, and the version. I will try to answer within a week.
