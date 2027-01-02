# Phomymo

A browser-based label designer for Phomemo thermal printers that connects over Web Bluetooth or WebUSB with no drivers required.

This is a fork of [transcriptionstream/phomymo](https://github.com/transcriptionstream/phomymo), rewritten from scratch in React instead of a handful of large plain JavaScript files.

Phomymo is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Phomemo.

<p>
  <img src=".github/assets/screenshot-desktop.png" alt="Phomymo continuous tape editor" width="600" />
  <img src=".github/assets/screenshot-mobile.png" alt="Phomymo mobile split-view editor" width="200" />
</p>

<p>
  <img src=".github/assets/screenshot-shipping.png" alt="Phomymo 4x6 shipping label editor" width="600" />
</p>

> [!NOTE]
> This fork is entirely vibe-coded. While I (the human) know React and have let the LLM overlords do numerous UX refinements and bugfixes,
> this was originally intended as a personal project that I decided to open-source in case other people find it useful.
> It works well for me, but your mileage may vary.

## Features

- Extensive printer support: 66 built-in printer profiles covering tape, D-series, M-series, industrial E-series, pocket roll, portable A4, shipping, and wide-format models (see below for full list).
- Fully rewritten Web UI using modern web frameworks and standards, backed by automated unit and browser tests.
- Installable offline PWA that keeps working without a network connection once loaded.
- Ready-to-run unprivileged Docker image.
- Continuous auto-width mode for tape printers, automatically fitting label length to your content.
- Text boxes with auto-fit font sizing, automatic box width sizing, accurate vertical centering, preserved leading spaces, inline editing directly on the canvas, and 7 bundled offline fonts (Inter, Merriweather, JetBrains Mono, Anton, Oswald, Nunito, Caveat).
- Images with aspect-ratio lock, brightness and contrast adjustments, and dithering modes, plus 1D barcodes (Code 128, EAN-13, UPC-A, Code 39), QR codes, and shapes with solid or dithered fills.
- Canvas editing with edge and center snapping while dragging or resizing, 45-degree rotation snapping, multi-select, undo/redo, layer ordering, and configurable placement for new elements.
- Touchpad two-finger horizontal and vertical panning, trackpad pinch-to-zoom, mouse wheel zoom, touchscreen pinch-zoom and panning, and a docked mobile properties drawer that keeps the live label visible while editing.
- Live 1-bit thermal print preview, per-printer density scales and calibration tests, configurable lead and trail gaps in millimeters, copy count, auto-pair on Print, and live battery, paper, and firmware status over Bluetooth and USB.
- Saved designs library in browser storage with JSON export and import.

> [!WARNING]
> Printing requires a Chromium-based browser (Chrome, Edge, Brave, Opera) over HTTPS or `localhost`. Firefox and Safari do not support Web Bluetooth or WebUSB. Android Chrome works with Bluetooth; iOS browsers are not supported.

## Supported Printers

When auto-detection is enabled in Settings, the app selects the matching printer model from the Bluetooth or USB device name and switches to a compatible label preset if needed.

| Family                    | Models                                                                                                                                                                                                                      | Transport                          |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Tape Printers             | D1600 / DM170, F12, LM1600 / LM2800, LT12, M950, M960, P12 / P12 Pro                                                                                                                                                        | BLE                                |
| Tape Printers (Laminated) | D480BT, D680BT, P24 / P580 / P780BT / P780BT Pro, P1000 / P3100 / P3100DJ, P3200                                                                                                                                            | BLE (USB: D480BT, D680BT, P780BT)  |
| Tape / D-Series           | A30, D10-D35 (incl. D30 / D30S Pro), D50 / P50, P15, Q30 / Q30S / Q31 / Q32, V30D                                                                                                                                           | BLE (USB: A30, D50, P15)           |
| M-Series                  | M20 Pro, M30 Pro, M100 / M150, M108TA / M110SA, M110 / M110S / M110C, M120 / M120C, M128, M200 / M200C, M220 / M220C, M221 / M250 / M260, M330 / M332, M420 / M421                                                          | BLE, USB (BLE only: M30 Pro, M128) |
| Industrial E-Series       | E50 / E50 Pro / E53 Pro, E600S / E8000, E9000                                                                                                                                                                               | BLE, USB                           |
| Pocket & M04 Series       | M02 / M02S / M02X / M02 Pro, M03 / M03S / M03AS, M04S / M04AS / M04AS-H / TK41, Q02, T02, Y02C                                                                                                                              | BLE (USB: M04S / M04AS)            |
| Portable A4 Printers      | A28 / B821 / M08F, G100 / H831 / Q302, M831-M836 / M832T / PR20, P831 / P832 / T831, S821 / S822 / S823, TP81-TP88 (tattoo)                                                                                                 | BLE, USB                           |
| Shipping & Desktop        | 650 / 650 Pro / 660, 6XL / 6XL Pro / PM643, AM-242 / AM-243, B246D, CT200 / T200 / T410, CT310 / T300 / T310 / T800, CT610-BT, D420 / D422S / D520, D530 / D530 Pro / PM-344-WF, ITPP129, PM-241 / PM-246S, QF238B / QF368B | BLE, USB (BLE only: B246D)         |
| Wide-Format & Strip       | KT320 / KT600, M660                                                                                                                                                                                                         | BLE, USB                           |

Printer wire protocols, density tables, USB VID/PID tables, and head widths are reverse-engineered from the official Android apps (Print Master, Phomemo, and Labelife) and official desktop, Linux, and ChromeOS USB drivers.

## Development and Build

Prerequisites: Node.js 22+ and `pnpm` (`corepack enable`).

```bash
pnpm install
pnpm dev
```

Build the production bundle (outputs to `dist/`):

```bash
pnpm build
pnpm preview
```

### Docker

Prebuilt multi-arch images (`linux/amd64` and `linux/arm64`) are published to GitHub Container Registry on `ghcr.io/wasdennnoch/phomymo`, or you can build locally from `Dockerfile`:

```bash
docker run -p 8080:8080 ghcr.io/wasdennnoch/phomymo:latest

# Or build locally
docker build -t phomymo .
docker run -p 8080:8080 phomymo
```

The container serves static assets via `nginx/nginx-unprivileged:1-alpine` on port 8080. Web Bluetooth and WebUSB require HTTPS when accessed from anything other than `localhost`, so put the container behind a TLS-terminating reverse proxy if hosting it on your LAN.

## Linting and Testing

Code quality checks use ESLint (TypeScript, React Hooks, React Refresh, jsx-a11y), Prettier (with Tailwind class sorting and Markdown formatting), markdownlint, and Knip for unused exports and dependencies. Running `pnpm install` registers a Husky pre-commit hook that checks staged files and runs `tsc --noEmit` before each commit.

Unit and component tests run with Vitest (jsdom), and browser integration tests run with Playwright on desktop and mobile viewports:

```bash
# Lint, formatting, and unused code checks
pnpm lint
pnpm lint:fix
pnpm lint:md
pnpm format
pnpm format:check
pnpm knip

# Typecheck
pnpm exec tsc --noEmit

# Unit and component tests
pnpm test

# Browser end-to-end tests (requires Chromium)
pnpm test:e2e

# Both test suites
pnpm test:all
```

If you already have a local Chromium binary installed, point Playwright at it with `CHROME_PATH=/path/to/chrome pnpm test:e2e`.

## Keyboard Shortcuts

| Shortcut                                 | Action                             |
| ---------------------------------------- | ---------------------------------- |
| `Ctrl/Cmd + Z`                           | Undo                               |
| `Ctrl/Cmd + Shift + Z` or `Ctrl/Cmd + Y` | Redo                               |
| `Ctrl/Cmd + D`                           | Duplicate selected                 |
| `Delete` / `Backspace`                   | Delete selected                    |
| `Escape`                                 | Clear selection / exit text editor |
| `Ctrl/Cmd + Enter`                       | Confirm inline text edit           |
| `Arrow keys`                             | Nudge by 1 px (`Shift` for 8 px)   |

## Connection Notes

- On Linux, Chrome and Chromium disable Web Bluetooth by default. Enable `chrome://flags/#enable-experimental-web-platform-features` and restart the browser (Firefox does not support Web Bluetooth on any platform).
- In the Bluetooth picker, choose entries showing a signal strength indicator; entries without one are often stale cached devices.
- On Linux, the kernel `usblp` driver claims USB thermal printers by default, which causes WebUSB `claimInterface` to fail. Unload it temporarily with `sudo modprobe -r usblp`, or unbind only the Phomemo vendor/product ID via a udev rule if you also use CUPS.

## Acknowledgments

- Original project: [transcriptionstream/phomymo](https://github.com/transcriptionstream/phomymo)
- Protocol reverse-engineering and density commands:
  - Official Android apps (Print Master, Phomemo, Labelife) and official Labelife/Phomemo desktop, Linux CUPS, and ChromeOS USB drivers (static analysis of BLE/USB wire protocols, MiniLZO framing, status notifications, and device catalogs)
  - [vivier/phomemo-tools](https://github.com/vivier/phomemo-tools) (CUPS driver, M110/M220/M02/M04S protocol and Issue #27 packet captures)
  - [soburi/phomemo_p12](https://github.com/soburi/phomemo_p12) (P12 initialization protocol)
  - [polskafan/phomemo_d30](https://github.com/polskafan/phomemo_d30) (D30 protocol research)
  - [whitechip4/Phomemo-M03-Mod](https://github.com/whitechip4/Phomemo-M03-Mod) (M03 80 mm roll support)
  - [yaddran/thermal-print](https://github.com/yaddran/thermal-print) (BLE printer status query commands)

## License

[MIT License](LICENSE). Bundled fonts are licensed under the SIL Open Font License 1.1; see [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
