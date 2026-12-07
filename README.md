# Xuanjian Desktop Pet (玄鉴仙族桌宠) v4.1.0

Electron desktop pet with ink-wash & warm-paper dual themes, per-pixel alpha click-through, drag inertia physics, edge-peek docking, fullscreen auto-hide, character quote bubbles, and live AI agent status probing.

Chinese documentation: [README_CN.md](README_CN.md).

## What's New in v4.1.0

- **Per-Pixel Alpha Hit-Testing**: Clicks and hover pass seamlessly through transparent margins around the portrait, registering only on opaque silhouette pixels.
- **Idle Breathing & Drag Physics Tilt**: Subtle GPU idle breathing, velocity-driven horizontal tilt with spring settle on drag, and ink-gold tap ripples.
- **Edge-Peek Mode**: Drag near the left/right screen edge to snap and tuck partially off-screen; hover to slide smoothly back out.
- **Fullscreen Auto-Hide**: Automatically hides while watching fullscreen videos, presenting slides, or gaming on Windows, and restores immediately when exiting fullscreen.
- **Xuanjian Quote Bubbles & Live Agent Statuses**: Lore-fitting short quotes appear on tap, character switch, Pomodoro focus/break milestones, and agent launch; **Codex**, **Antigravity**, **DSH**, and **Grok Bot** display live running/online status pills.

## Run & Build

```bash
npm install
npm start       # Launch the desktop pet
npm test        # Run unit tests (16 checks)
npm run dist    # Build Windows portable exe and zip under dist/
```
