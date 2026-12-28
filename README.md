<div align="center">
  <img src="src/assets/mimora-squircle.png" width="88" height="88" alt="Mimora" />
  <h1>Mimora</h1>
  <p><strong>Your reaction library. One hotkey away.</strong></p>
  <p>A local-first Windows reaction library with a global hotkey picker, app-aware sharing, and portable backups.</p>
  <p>
    <a href="https://mimora.kuberbassi.com">Website</a> ·
    <a href="https://github.com/kuberbassi/mimora/releases/latest">Download</a> ·
    <a href="https://github.com/kuberbassi/mimora/issues">Support</a>
  </p>
</div>

---

## What you can do

| Collect | Find | Share | Keep |
| --- | --- | --- | --- |
| Import GIFs, videos, images, and links | Search by title, tag, or mood | Open the Quick Picker with `Ctrl + Shift + G` | Back up your library with ZIP or optional Google Drive sync |

Mimora also includes collections, favourites, mood tagging, app-aware paste, and a review queue. Your library and imported media are stored locally on your Windows device.

## Quick Picker

Press the configurable global hotkey (default `Ctrl + Shift + G`) from another app, search your library, and select a reaction. Mimora remembers the foreground window and copies the chosen format to the clipboard; with auto-paste enabled, it returns focus and sends paste to that window. Smart mode uses a share link for Discord when available, prepares an MP4 for WhatsApp or Telegram, and otherwise uses a file. Paste format and auto-paste are configurable; the receiving app ultimately determines how the content appears.

```mermaid
flowchart LR
    A[Global hotkey] --> B[Quick Picker]
    B --> C[Search local library or KLIPY Discover]
    C --> D[Select with keyboard]
    D --> E[Choose link or media file]
    E --> F[Windows clipboard]
    F --> G[Optionally return to previous app and paste]
```

The picker is created hidden on first use and shown after its interface is ready. A recently hidden picker can be reused; when idle, Mimora lowers its WebView memory target and eventually destroys the window. Optional Windows startup opens Mimora in the tray without opening the main window. Startup and retrieval times vary with the device, media, and network.

| Shortcut | Action |
| --- | --- |
| `Ctrl + Shift + G` | Open or close Quick Picker (default; configurable) |
| Type | Search the selected scope |
| `Tab` / `Shift + Tab` | Cycle scopes forward / backward |
| Arrow keys | Move between reactions |
| `Enter` | Copy selection and optionally auto-paste |
| `Esc` | Clear search, then close |

## Library, KLIPY and backups

Mimora stores library metadata, tags, collections, favourites and settings in a local SQLite database. Imported GIFs, videos and images are managed as local media; links can be imported too. KLIPY Discover searches the external service, and using or favouriting a result records it in Recent and saves a local metadata bookmark with provider URLs rather than a permanent copy of its media. Discover, remote previews and retrieval require a network connection. For WhatsApp and Telegram, Mimora can temporarily download a KLIPY GIF and convert it to MP4 for the clipboard; if preparation fails, it falls back to the link.

Export a ZIP from Settings for a portable backup: it contains a JSON manifest and available local media, plus references for provider bookmarks. The export reports unavailable local files, which cannot be recovered from that archive. Local automatic JSON snapshots preserve library data and settings, but do not bundle media; use a ZIP for portability. Optional Google Drive sync stores the portable backup in the app's private Drive app-data folder.

On ZIP restore, Mimora checks the manifest and archived media sizes and hashes, stages files separately, and rejects missing or damaged archived media before applying the library data. Older JSON snapshots can also be restored, but their local file paths may not exist on another device. A malformed or incompatible backup can fail to restore; keep a known-good ZIP and re-import missing files when needed. Provider bookmarks remain dependent on their remote URLs.

## Download and help

Get the latest installer from [GitHub Releases](https://github.com/kuberbassi/mimora/releases/latest). See the [interactive preview](https://mimora.kuberbassi.com), [Privacy Policy](https://mimora.kuberbassi.com/privacy/), and [Terms](https://mimora.kuberbassi.com/terms/). For help, [open an issue](https://github.com/kuberbassi/mimora/issues) or email [me@kuberbassi.com](mailto:me@kuberbassi.com).

## Build from source

Requires Node.js and Rust. Run the desktop app in development mode:

```bash
npm install
npm run tauri dev
```

Build a Windows release by pushing a version tag such as `v1.0.1`. GitHub Actions builds the installer and publishes a GitHub Release. The KLIPY API key is supplied to the workflow through the `MIMORA_KLIPY_API_KEY` repository Actions secret.

## Website

The landing page lives in [`site/`](site/) and deploys from `main` through GitHub Actions.

```bash
cd site
npm install
npm run build
```

<div align="center">
  <a href="https://klipy.com">
    <img src="src/assets/powered-by-klipy-lightbg.svg" height="22" alt="Powered by KLIPY" />
  </a>
</div>


Copyright © 2026 Kuber Bassi. Original project source code is licensed under the [GNU General Public License v3.0 only](LICENSE). Third-party components and assets retain their own licenses and notices.


## Code signing policy

See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) for signing status, team roles, privacy policy, and verification details. Windows installers are currently unsigned and verified with SHA-256 checksums and GitHub Artifact Attestations (free SignPath Foundation signing deferred until broader community visibility).
