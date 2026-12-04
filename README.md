<div align="center">
  <br />
  <img src="src/assets/mimora-squircle.png" width="104" height="104" alt="Mimora" />
  <h1>Mimora</h1>
  <p><strong>Local-first Liquid Glass GIF &amp; reaction library for Windows 11.</strong></p>

  <p>
    <a href="https://github.com/kuberbassi/mimora/releases/latest">
      <img src="https://img.shields.io/badge/Release-v0.1.0-7c3aed?style=for-the-badge" alt="Release v0.1.0" />
    </a>
    <img src="https://img.shields.io/badge/Tauri_2-React_+_Rust-5b21b6?style=for-the-badge" alt="Tauri 2" />
    <img src="https://img.shields.io/badge/Engine-Local_SQLite-4c1d95?style=for-the-badge" alt="SQLite" />
    <img src="https://img.shields.io/badge/Platform-Windows_11-2e1065?style=for-the-badge" alt="Windows 11" />
  </p>
</div>

<br />

## Overview

| Capability | Details |
| :--- | :--- |
| **Quick Picker** | Floating squircle glass overlay summoned from anywhere via `Ctrl + Shift + G` |
| **App-Aware Paste** | Pastes native `.gif` URLs in Discord, looping `.mp4` clips in WhatsApp / Telegram, and real `.gif` files elsewhere |
| **Drag & Drop** | Drag any reaction straight out of the Quick Picker into desktop apps or browser tabs |
| **Zero-AI Engine** | Local rule tokenizer sorts clips into `Anime & Cartoons` or `Live & Memes` plus 9 reaction vibes (`Me IRL`, `General`, and 7 reactions) |
| **Typo-Tolerant Search** | Matches titles, tags, vibes, and fuzzy queries offline in milliseconds |
| **Instant Actions** | Optimistic 0 ms Heart, Star, Edit, Delete, and Triage updates backed by debounced non-blocking snapshots |
| **One-Key Triage** | Stage categories with `1-9` (`Me IRL` &amp; `General` included), `A`/`L` (type), `F` (fav), `N` (rename), and `Enter` to confirm |
| **URL & Folder Import** | Paste Tenor, KLIPY, Google, or direct media URLs, or import folders with perceptual duplicate detection |
| **Offline FFmpeg Sidecar** | Optional 1-click `ffmpeg.exe` in app data for offline `.mp4` &harr; `.gif` conversion and compact `240px` grid micro-previews |
| **KLIPY Discover** | Infinite scroll with direct 1-click copy/paste and instant Star to Favourites (Powered by KLIPY) |
| **Tray & Memory Engine** | Single-instance guard, tray version &amp; GitHub shortcut, virtualized grid unloading, WebView2 minimize trim, and idle tray teardown |
| **Auto-Updates** | Optional background check against GitHub latest release with 1-click passive installer download &amp; SHA-256 verification |
| **Portable Backup** | Debounced local snapshots, 1-click `.zip` export and restore, and clean factory reset (library, packs, settings, API key, sidecar) |

<br />

## Quick Controls

| Shortcut | Action |
| :--- | :--- |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd> | Toggle floating Quick Picker |
| <kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd> | Cycle scopes (`Library`, `Local`, `Favs`, `Recent`, `Discover`) |
| <kbd>Arrow Keys</kbd> | Navigate grid |
| <kbd>Enter</kbd> | Copy &amp; auto-paste into previous window |
| <kbd>Esc</kbd> | Clear search or hide Quick Picker |

<br />

## Tech Stack

`Tauri 2` &middot; `React 19` &middot; `TypeScript` &middot; `Tailwind CSS v4` &middot; `Motion` &middot; `Phosphor Icons` &middot; `Rust` &middot; `SQLite (WAL)` &middot; `WebView2 COM` &middot; `Win32 Clipboard / Shell`

<br />

## Build From Source

```bash
npm install
npm run tauri dev
```

Create a Windows production installer:

```bash
npm run tauri build
```

<br />

<div align="center">
  <a href="https://klipy.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="src/assets/powered-by-klipy.svg" />
      <source media="(prefers-color-scheme: light)" srcset="src/assets/powered-by-klipy-lightbg.svg" />
      <img src="src/assets/powered-by-klipy-lightbg.svg" height="22" alt="Powered by KLIPY" />
    </picture>
  </a>
</div>
