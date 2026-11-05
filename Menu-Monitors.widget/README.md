# Menu Monitors

A compact menu-bar-style widget that shows three vertical system meters — **CPU**, **GPU**, and **RAM** — with live usage percentages. Each meter fills and changes color based on load: blue when idle, yellow above 50%, and red above 90%.

![Screenshot](screenshot.png)

## Features

- Three vertical "battery-style" meters for CPU, GPU, and RAM usage
- Animated fill with smooth easing transitions
- Color-coded load levels:
  - 🔵 Blue — under 50% usage
  - 🟡 Yellow — 51–90% usage
  - 🔴 Red — above 90% usage
- Compact ~115×30 px footprint, fits in or next to the menu bar
- Renders as a driven window layer (`renderMode: "window"` with `zIndex: "top"`)
- Available on all workspaces

## How It Works

The widget polls a macOS shell command every **2 seconds** and parses the output:

| Metric | Source |
| ------ | ------ |
| CPU | `top -l 2 -n 0 -s 1` — computed as 100 − idle percentage |
| GPU | `ioreg -r -d 1 -w 0 -c IOAccelerator` — "Device Utilization %" |
| RAM | `memory_pressure` — computed as 100 − free percentage |

Values are clamped to the 0–100 range, and the last successful readings are kept if a poll fails.

## Installation

1. Copy this folder (`Menu-Monitors.widget/`) into your widgets directory.
2. Reload your widget host (App in App).
3. The widget appears as a strip of three meters.

## Configuration

All options live in `config.json`:

| Option | Value | Description |
| ------ | ----- | ----------- |
| `name` | `Menu Monitors` | Display name of the widget |
| `width` | `105` | Widget width in px |
| `height` | `30` | Widget height in px |
| `renderMode` | `window` | Rendered as a native window layer |
| `zIndex` | `top` | Always above other windows |
| `onAllWorkspaces` | `true` | Visible on every macOS Space |
| `clickThrough` | `false` | Mouse clicks are captured (not passed through) |
| `refreshFrequency` | `null` | Refresh handled internally by the React timer (2s) |
| `liquidGlass` | `{ enabled: false }` | Liquid Glass background disabled |

### Customizing

- **Poll interval** — change `setInterval(poll, 2000)` in `index.jsx`.
- **Colors** — edit the `BLUE`, `YELLOW`, and `RED` constants or the thresholds in `colorFor()`.
- **Size** — adjust `width`/`height` in `config.json`; meters scale via flexbox.

## Notes

- GPU utilization comes from `IOAccelerator`, which works on systems with an integrated or discrete GPU reporting that registry entry. On some Macs (e.g. Apple Silicon in certain workloads) this may return no value; the meter then stays at 0.
- The shell command is re-executed on every poll; a `busy` ref prevents overlapping runs.
- The widget is not click-through, so you can click/toggle it, but it also blocks clicks in its area.
