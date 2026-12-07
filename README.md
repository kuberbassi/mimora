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
    <td><strong>☁️ Portable &amp; Drive backups</strong><br />Export consistent ZIP archives or sync automatically to your private Google Drive App Data folder.</td>
  </tr>
  <tr>
    <td><strong>📥 Import links or custom clips</strong><br />Paste GIF/Tenor/KLIPY links or upload custom GIF, WebP, MP4, WebM, PNG, or JPG clips with automatic formatting and mood tagging.</td>
    <td><strong>🔒 Vault-safe local storage</strong><br />User media copies safely into Windows AppData while KLIPY favourites stay clean CDN bookmarks.</td>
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

## KLIPY Discover

- **Bookmark-style Favourites:** Starring a KLIPY GIF in Discover saves only its ID, title, original KLIPY URLs, and tags as a Favourite bookmark. It never writes permanent KLIPY media files into your Local Library (`source_type = 'local'`).
- **Original URL Usage:** Copying or using a KLIPY GIF routes directly through its original KLIPY CDN URL (`Powered by KLIPY` attribution shown in Discover, Quick Picker, and bookmarked tiles). Mimora never downloads, caches in `_tmp`, or FFmpeg-transcodes KLIPY media.
- **Credential Handling (OWASP MASWE-0004):**
  - Release installers use the repository Actions secret **`MIMORA_KLIPY_API_KEY`** (`Repository -> Settings -> Secrets and variables -> Actions`).
  - `src-tauri/build.rs` applies a per-build OS CSPRNG XOR byte mask and slot permutation so no contiguous plaintext key literal sits in `.rdata` (avoiding raw `option_env!()` literals). At runtime, `klipy_cred.rs` reconstructs the key transiently inside a `zeroize::Zeroizing<String>` buffer exclusively inside Rust backend HTTP calls, scrubs URL tokens from errors/logs via `without_url()` and `redact_klipy_secrets()`, and never exposes the credential to frontend JS or Tauri commands.
  - Development builds resolve `MIMORA_KLIPY_API_KEY` from the runtime environment.
  - **Remaining client-side risk:** Because requests originate directly from the desktop client to `api.klipy.com` without an intermediary backend proxy, client-side masking only raises the bar against static binary inspection (`strings`/scanners). An attacker with local debugger access, memory inspection, or TLS interception can still extract the active key at runtime; provider-side KLIPY rate limits, quota alerts, and secret rotation via CI releases remain necessary.

## Google Drive Cloud Backup (OAuth 2.0)

- **Scoped Access:** Uses only `https://www.googleapis.com/auth/drive.appdata` (hidden app-specific backup folder) and `https://www.googleapis.com/auth/userinfo.email`, encrypted locally via Windows DPAPI (`CryptProtectData`).
- **Consistent Format:** Cloud sync writes the same portable `mimora-cloud-backup.zip` (`manifest.json` + local `media/` files + KLIPY bookmark references) alongside `mimora-cloud-manifest.json` for fast incremental metadata updates.
- **Release Credentials:** Add `MIMORA_GOOGLE_CLIENT_ID` and `MIMORA_GOOGLE_CLIENT_SECRET` in GitHub Repository Actions Secrets (or configure a personal Desktop OAuth Client inside **Settings -> Google Drive Cloud Backup**).

## 🛠️ Build a release

Create a version tag such as `v1.0.0` to run the Windows release workflow. It builds the installers and publishes them to GitHub Releases.

## 🌍 Website

The responsive website is in [`site/`](site/), including [Privacy Policy](https://mimora.kuberbassi.com/privacy/) and [Terms of Service](https://mimora.kuberbassi.com/terms/). GitHub Actions deploys it to [mimora.kuberbassi.com](https://mimora.kuberbassi.com) when `site/` changes reach `main`.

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
