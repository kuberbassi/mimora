# Releasing Mimora

Releases are fully automatic (`.github/workflows/release.yml`).

1. Every push to `main` (except docs, `*.md`, `site/**`, `.github/release-notes/**`, or commits containing `[skip ci]` / `chore(release)`) starts the workflow.
2. `prepare` computes the next version: highest `vX.Y.Z` tag, patch + 1 (`scripts/release/next-version.mjs`). It skips if HEAD is already tagged or only `chore(release)` commits follow the last tag.
3. `build-windows` stamps the version (`scripts/release/set-version.mjs`: package.json, package-lock.json, tauri.conf.json, Cargo.toml, Cargo.lock), runs frontend + Rust tests and clippy, builds with `tauri build`, and renames artifacts:
   - `Mimora-X.Y.Z-windows-x64-setup.exe` (NSIS, per-user, used by the updater)
   - `Mimora-X.Y.Z-windows-x64.msi`
4. `release` runs only if all builds succeeded: writes `checksums-sha256.txt`, creates the tag and GitHub Release (generated notes), then commits the stamped version files to `main` as `chore(release): vX.Y.Z [skip ci]`.

## Minor / major bumps
Actions → Release → Run workflow → choose `bump` = `minor` or `major`.

## Required repository secrets
- `MIMORA_KLIPY_API_KEY` (build fails without it)
- `MIMORA_GOOGLE_CLIENT_ID`, `MIMORA_GOOGLE_CLIENT_SECRET` (Google Drive sync)

## Auto-update
The app checks `releases/latest` 10 s after start and every 6 h (setting `autoUpdate` is on by default), picks the `*-windows-x64-setup.exe` asset (falls back to legacy `*-setup.exe`, `.exe`, `.msi`), verifies the GitHub SHA-256 digest, then runs the installer silently (`/S /UPDATE /R`). The app installs per-user, so no UAC prompt. The app also launches at login hidden in the tray (`--autostart`), enabled by default.


## Ed25519 Checksum Signing Public Key
Releases automatically sign `checksums-sha256.txt` → `checksums-sha256.txt.sig` using the repository's `UPDATE_SIGNING_PRIVATE_KEY` secret. Verify with:
```sh
node scripts/release/sign-checksums.mjs --verify checksums-sha256.txt checksums-sha256.txt.sig MCowBQYDK2VwAyEAaLGPRFXlcdKoEeYhN1N8E4nazkPv9dT+5mSIgjvCS/U=
```
