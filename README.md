# WrenchRookie: car maintenance and diagnostics

A personal app for keeping cars healthy: live engine data from an OBD-II Bluetooth adapter, mileage and MPG tracking, a maintenance tracker built on factory intervals, trouble code lookup, and a searchable copy of your own service manual.

## Features

- **Garage**: vehicles, odometer, fill-ups and MPG, what's due next, recent drives.
- **Live**: RPM, speed, coolant, throttle, load, battery, fuel level, instant and trip MPG over a BLE ELM327 adapter (tested profile: Veepeak OBDCheck BLE+). Each drive is logged and added to the odometer. **Try demo** runs a simulated car.
- **Maintenance**: factory schedules for the 2016–2019 Ford Explorer and the 2007–2011 Honda CR-V (with Maintenance Minder codes like `B12`), plus a general schedule for other cars. Every interval is editable.
- **Diagnostics**: reads stored and pending codes, explains them in plain English, shows emissions readiness, clears codes, and links each code to the matching pages of your manual.
- **Manual**: upload a PDF; every page is indexed on the device for search.
- **Fix it**: step-by-step DIY repair guides for a trouble code, a maintenance item or a problem you type. Each guide is written by Claude from the matching pages of your manual plus web search, with a DIY rating (Easy, Moderate, Advanced, Shop recommended), time, tools, parts, specs, safety notes and sources. Guides are saved to your account.

### Repair guides setup

Guides are written by the server function `api/guide.ts` on Vercel, so the API key never reaches the browser. In the Vercel project's Environment Variables set:

- `ANTHROPIC_API_KEY`: an Anthropic API key (console.anthropic.com).
- `GUIDE_ALLOWED_EMAILS`: comma-separated sign-in emails allowed to create guides (each costs roughly $0.30).

The `records` table must accept the `guides` kind (`supabase/migrations/20261204_allow_guides_kind.sql`).

All data is stored on the device (IndexedDB). Nothing is sent to a server.

## Versions and releases

The app is versioned (see `package.json`) and its plain-English release notes live in `CHANGELOG.md`, which the app shows under Account > What's new. Changes go to the `staging` branch and the test site first, then to `main` and the real app. See [RELEASING.md](RELEASING.md).

## Running it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests
npm run build
```

## Using the adapter

Web Bluetooth works in **Chrome or Edge** on Mac, Windows, ChromeOS and Android. Plug the adapter in, turn the ignition on, open **Live** and press **Connect adapter**. iPhone browsers do not support Web Bluetooth, so live data on iPhone needs the native wrapper (planned, see below).

## Manuals and copyright

Factory service manuals are copyrighted. The app does not ship any manual; you add a PDF you own for your own car.

## Roadmap

1. iPhone app (Capacitor wrapper with a native BLE plugin) so live data works on the phone.
2. Reminders, cloud sync between phone and computer, and Ford/Honda enhanced codes.
