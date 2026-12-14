# Phomymo

A browser-based label designer for Phomemo thermal printers that connects over Web Bluetooth or WebUSB with no drivers required.

This is a fork of [transcriptionstream/phomymo](https://github.com/transcriptionstream/phomymo), rewritten from scratch in React instead of a handful of large plain JavaScript files.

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

- Rewritten using modern web frameworks and standards, backed by automated unit and browser tests.
- Installable offline PWA that keeps working without a network connection once loaded.
- Ready-to-run unprivileged Docker image.
- Continuous auto-width mode for tape printers, automatically fitting label length to your content.
- Text boxes with auto-fit font sizing, automatic box width sizing, accurate vertical centering, preserved leading spaces, inline editing directly on the canvas, and 7 bundled offline fonts (Inter, Merriweather, JetBrains Mono, Anton, Oswald, Nunito, Caveat).
- Images with aspect-ratio lock, brightness and contrast adjustments, and dithering modes, plus 1D barcodes (Code 128, EAN-13, UPC-A, Code 39), QR codes, and shapes with solid or dithered fills.
- Canvas editing with edge and center snapping while dragging or resizing, 45-degree rotation snapping, multi-select, undo/redo, layer ordering, and configurable placement for new elements.
- Touchpad two-finger horizontal and vertical panning, trackpad pinch-to-zoom, mouse wheel zoom, touchscreen pinch-zoom and panning, and a docked mobile properties drawer that keeps the live label visible while editing.
- Live 1-bit thermal print preview, per-printer density scales and calibration tests, configurable lead and trail gaps in millimeters, copy count, auto-pair on Print, and live battery, paper, and firmware status over Bluetooth.
- Saved designs library in browser storage with JSON export and import.
- Expanded printer support including D50, M03 80 mm rolls, M04S 15 mm rolls, and improved print density handling across printer families.

> [!WARNING]
> Printing requires a Chromium-based browser (Chrome, Edge, Brave, Opera) over HTTPS or `localhost`. Firefox and Safari do not support Web Bluetooth or WebUSB. Android Chrome works with Bluetooth; iOS browsers are not supported.

## Supported Printers

| Model                  | Print Width              | Protocol | Transport | Notes                                                      |
| ---------------------- | ------------------------ | -------- | --------- | ---------------------------------------------------------- |
| P12 / P12 Pro          | 12 mm                    | P12      | BLE       | Continuous auto-width tape, 4 density levels               |
| A30                    | 12-15 mm                 | P12      | BLE       | Continuous auto-width tape                                 |
| D30 / D35 / Q30 / Q30S | 6-15 mm                  | D-series | BLE       | Rotated tape, die-cut and continuous                       |
| D50                    | 16-24 mm                 | D-series | BLE       | Wide rotated tape, die-cut and continuous                  |
| M110 / M110S / M120    | 20-48 mm                 | M110     | BLE, USB  | Die-cut, round, and continuous rolls (M110S right-aligned) |
| M200 / M250            | 20-75 mm                 | M-series | BLE, USB  | Die-cut, round, and continuous rolls                       |
| M220 / M221 / M260     | 20-72 mm                 | M-series | BLE, USB  | Die-cut, round, and continuous rolls (M220 right-aligned)  |
| M02 / M02S / M02X      | 48 mm                    | M02      | BLE       | Pocket continuous paper rolls                              |
| M02 Pro                | 15 / 25 / 53 mm          | M02      | BLE       | 300 DPI continuous rolls                                   |
| M03                    | 53 / 80 mm (72 mm print) | M-series | BLE       | Dual-width pocket continuous rolls                         |
| T02                    | 48 mm                    | M-series | BLE       | Mini sticker rolls                                         |
| M04S / M04AS           | 15 / 53 / 80 / 110 mm    | M04      | BLE       | 300 DPI multi-width continuous rolls                       |
| PM-241 / PM-241-BT     | 25-102 mm                | TSPL     | USB, BLE  | Shipping and barcode labels                                |
| D520                   | 20-108 mm                | TSPL     | BLE, USB  | Shipping, square, and barcode labels                       |

When auto-detection is enabled in Settings, the app selects the matching printer model from the Bluetooth or USB device name and switches to a compatible label preset if needed.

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
  - [vivier/phomemo-tools](https://github.com/vivier/phomemo-tools) (CUPS driver, M110/M220/M02/M04S protocol and Issue #27 packet captures)
  - [soburi/phomemo_p12](https://github.com/soburi/phomemo_p12) (P12 initialization protocol)
  - [polskafan/phomemo_d30](https://github.com/polskafan/phomemo_d30) (D30 protocol research)
  - [whitechip4/Phomemo-M03-Mod](https://github.com/whitechip4/Phomemo-M03-Mod) (M03 80 mm roll support)
  - [yaddran/thermal-print](https://github.com/yaddran/thermal-print) (BLE printer status query commands)

## License

[MIT License](LICENSE). Bundled fonts are licensed under the SIL Open Font License 1.1; see [THIRD_PARTY_LICENSES.txt](public/THIRD_PARTY_LICENSES.txt).
