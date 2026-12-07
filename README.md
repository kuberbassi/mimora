<div align="center">
  <br />
  <img src="src/assets/mimora-squircle.png" width="92" height="92" alt="Mimora" />
  <h1>Mimora</h1>
  <p><strong>Your GIF library. One hotkey away.</strong></p>
  <p>Local-first reactions for Windows 11 | fast, private, ready anywhere.</p>

  <p>
    <a href="https://mimora.kuberbassi.com">🌐 Website</a> &nbsp;·&nbsp;
    <a href="https://github.com/kuberbassi/mimora/releases/latest">⬇️ Download</a> &nbsp;·&nbsp;
    <a href="https://github.com/kuberbassi/mimora">⭐ GitHub</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Windows-11-6d28d9?style=flat-square" alt="Windows 11" />
    <img src="https://img.shields.io/badge/Tauri-2-5b21b6?style=flat-square" alt="Tauri 2" />
    <img src="https://img.shields.io/badge/Storage-Local%20SQLite-4c1d95?style=flat-square" alt="Local SQLite" />
  </p>
</div>

---

## ✨ Made for quick reactions

<table>
  <tr>
    <td width="50%"><strong>⚡ Quick Picker</strong><br />Open your library anywhere with <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd>.</td>
    <td width="50%"><strong>📋 App-aware paste</strong><br />Share the right GIF or looping video in Discord, WhatsApp, Telegram, and more.</td>
  </tr>
  <tr>
    <td><strong>🔎 Find it fast</strong><br />Search locally by title, tag, mood, or typo.</td>
    <td><strong>🗂️ Keep it yours</strong><br />Organize favourites and collections. Your library stays on your device.</td>
  </tr>
  <tr>
    <td><strong>🎭 Sort in a tap</strong><br />Triage reactions by mood with keyboard shortcuts.</td>
    <td><strong>💾 Back up and restore</strong><br />Portable ZIPs include media, favourites, collections, and settings.</td>
  </tr>
</table>

## ⌨️ Quick controls

| Keys | Action |
| :--- | :--- |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>G</kbd> | Open or close Quick Picker |
| <kbd>Tab</kbd> | Switch library scope |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | Navigate reactions |
| <kbd>Enter</kbd> | Copy and paste |
| <kbd>Esc</kbd> | Clear search or close |

## 🚀 Get started

Download the latest Windows installer from [Releases](https://github.com/kuberbassi/mimora/releases/latest), or explore the [interactive preview](https://mimora.kuberbassi.com).

To run from source:

```bash
npm install
npm run tauri dev
```

## 🌐 KLIPY Discover

Official release builds use the repository Actions secret **`MIMORA_KLIPY_API_KEY`**.

**Secret location:** Repository → **Settings → Secrets and variables → Actions → Repository secrets** → **New repository secret**.

KLIPY attribution is shown in Discover. The app does not ask users to enter an API key.

## 🛠️ Build a release

Create a version tag such as `v0.1.11` to run the Windows release workflow. It builds the installers and publishes them to GitHub Releases.

## 🌍 Website

The responsive website is in [`site/`](site/). GitHub Actions deploys it to [mimora.kuberbassi.com](https://mimora.kuberbassi.com) when `site/` changes reach `main`.

```bash
cd site
npm install
npm run build
```

<div align="center">
  <a href="https://klipy.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="src/assets/powered-by-klipy.svg" />
      <source media="(prefers-color-scheme: light)" srcset="src/assets/powered-by-klipy-lightbg.svg" />
      <img src="src/assets/powered-by-klipy-lightbg.svg" height="22" alt="Powered by KLIPY" />
    </picture>
  </a>
</div>
