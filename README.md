# Xuanjian Desktop Pet (玄鉴仙族桌宠) v4.0.0

Electron desktop pet with ink-wash & warm-paper dual themes, 37 built-in characters (with multi-outfit variants), a hover monochrome SVG dock, 4 independent non-locking side panels, and a multi-AI agent launcher.

Chinese documentation: [README_CN.md](README_CN.md).

## Highlights in v4.0.0

- **Clean Idle Pet & Monochrome SVG Dock**: Shows only the character portrait at rest; hovering reveals a crisp SVG icon dock with `Ctrl + Wheel` scaling (120–380 px), smooth fade transitions, and auto left/right panel placement without moving the pet.
- **Dual Theme**: Built-in **Ink (`墨笺`)** dark theme (default) and **Paper (`宣纸`)** light theme across both pet panels and the manager window.
- **4 Independent Side Panels**:
  - **Pomodoro**: Progress bar, `15/25/45/60` presets, in-place restart, and a floating capsule pill when the panel is closed.
  - **Memo / Deadlines**: Two-column date/time form with persistent task & deadline tracking in user data (`tools.json`).
  - **Hardware & Display**: Live CPU / RAM / GPU / network stats and one-click Windows display mode switching (`External Only` / `Extend`).
  - **Multi-AI Agent Launcher**: Auto-detects and launches **Codex**, **Antigravity**, **DSH** (`127.0.0.1:3080` probe + auto-start), and **Grok Bot**, with customizable executable/protocol overrides.
- **3-Column Gallery Manager**: Browse 37 built-in characters & variants, pin favorites, upload/rename custom portraits, record custom global hotkeys, and configure AI agents.

## Run & Build

```bash
npm install
npm start       # Launch the desktop pet
npm test        # Run logic tests (12 checks)
npm run dist    # Build Windows portable exe and zip under dist/
```
