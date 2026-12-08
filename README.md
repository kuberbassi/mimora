<div align="center">
  <img src="src/assets/mimora-squircle.png" width="88" height="88" alt="Mimora" />
  <h1>Mimora</h1>
  <p><strong>Your GIF library. One hotkey away.</strong></p>
  <p>A local-first reaction library and Quick Picker for Windows 11.</p>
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

## Quick controls

| Shortcut | Action |
| --- | --- |
| `Ctrl + Shift + G` | Open or close Quick Picker |
| `Tab` | Change library scope |
| Arrow keys | Move between reactions |
| `Enter` | Copy and paste |
| `Esc` | Clear search or close |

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
