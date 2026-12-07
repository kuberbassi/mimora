<div align="center">
  <br />
  <img src="src/assets/mimora-squircle.png" width="104" height="104" alt="Mimora" />
  <h1>Mimora</h1>
  <p><strong>Local-first Liquid Glass GIF &amp; reaction library for Windows 11.</strong></p>

  <p>
    <a href="https://mimora.kuberbassi.com">
      <img src="https://img.shields.io/badge/Website-mimora.kuberbassi.com-6d28d9?style=for-the-badge" alt="Website mimora.kuberbassi.com" />
    </a>
    <a href="https://github.com/kuberbassi/mimora/releases/latest">
      <img src="https://img.shields.io/badge/Release-v0.1.10-7c3aed?style=for-the-badge" alt="Release v0.1.10" />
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
| **Zero-AI Engine** | Local rule tokenizer sorts clips into `Anime & Cartoons` or `Live & Memes` plus 15 reaction moods (`Laugh`, `Fun`, `Hype`, `Love`, `Rage`, `Shock`, `Shade`, `Serious`, `Tired`, `Relax`, `Dead`, `Sad`, `Reply`, `Me IRL`, `General`) |
| **Typo-Tolerant Search** | Matches titles, tags, vibes, and fuzzy queries offline in milliseconds |
| **Instant Actions** | Optimistic 0 ms Heart, Star, Edit, Delete, and Triage updates backed by debounced non-blocking snapshots |
| **One-Key Triage** | Stage categories with `1-9` (`Laugh` through `Tired`, plus click pills for `Relax`, `Dead`, `Sad`, `Reply`, `Me IRL`, `General`), `A`/`L` (type), `F` (fav), `N` (rename), and `Enter` to confirm |
| **URL & Folder Import** | Paste Tenor, KLIPY, Google, or direct media URLs, or import folders with perceptual duplicate detection |
| **Offline FFmpeg Sidecar** | Optional 1-click `ffmpeg.exe` in app data for offline `.mp4` &harr; `.gif` conversion and compact `240px` grid micro-previews |
| **KLIPY Discover** | Infinite scroll powered by KLIPY Production API with direct 1-click copy/paste, `Powered by KLIPY` attribution, persistent `customer_id`, and instant Star to Favourites |
| **Tray & Memory Engine** | Single-instance guard, `0`-WebView `--autostart` Windows tray launch (~8.6 MB RAM), virtualized grid unloading, minimize suspend, and post-destroy working-set trim |
| **Auto-Updates** | Optional background check against GitHub latest release with 1-click passive installer download &amp; SHA-256 verification |
| **Portable Backup** | Debounced local snapshots, 1-click `.zip` export and restore with media, favourites, collections, and settings, plus a clean factory reset for the library, packs, and sidecar |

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

## KLIPY Production API &amp; Public Configuration

Mimora uses the **KLIPY GIF API v1** (`api.klipy.com/api/v1`) for online GIF discovery, with `Powered by KLIPY` attribution, direct CDN media rendering (`static*.klipy.com`), and an anonymous per-install `customer_id` stored locally in SQLite. The app does not expose a custom API key setting. Official release builds receive the key at compile time through GitHub Actions.

Add the key as an environment secret named `MIMORA_KLIPY_API_KEY` under the repository's **Settings -> Environments -> release -> Environment secrets**. The release workflow validates the secret and injects it into Rust checks and the Windows installer build. Do not commit the key or add it to the app's settings.

To embed a key when building locally in PowerShell:

```powershell
$env:MIMORA_KLIPY_API_KEY="your_klipy_production_key"
npm run tauri build
```

<br />

## Official Website (`site/`)

The responsive product website (`mimora.kuberbassi.com`) lives under `site/`. It includes the interactive product preview, Windows download links, and search and social metadata. GitHub Actions deploys it to Pages on pushes to `main` that change `site/**`.

```bash
cd site
npm install
npm run build
```

GitHub Actions builds and deploys the site to GitHub Pages whenever files under `site/` are pushed to `main`. You can also run the **Deploy Website** workflow manually from the Actions tab. The workflow is defined in [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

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
