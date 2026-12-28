# Code signing policy

Windows installers are currently **unsigned** (free open-source code signing via SignPath Foundation is deferred until the project reaches broader public visibility) and are verified via SHA-256 checksums (`checksums-sha256.txt`), optional Ed25519 detached signatures (`checksums-sha256.txt.sig`), and GitHub Artifact Attestations.

If SignPath Foundation is approved in the future:
Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## Team roles
- **Committers and reviewers:** [@kuberbassi](https://github.com/kuberbassi) (repository owner; MFA enabled on GitHub and SignPath)
- **Approvers:** [@kuberbassi](https://github.com/kuberbassi) (every signing request requires manual approval)

## Signed vs. upstream binaries
Only first-party Mimora binaries compiled from this repository by GitHub Actions are intended for signing.

## Privacy policy
This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

Network activity is limited to:
- Checking `https://api.github.com/repos/kuberbassi/mimora/releases/latest` (and downloading official updates from GitHub Releases) when auto-update or manual update check is enabled.
- Optional user-initiated GIF/media searches via KLIPY and optional user-configured Google Drive sync (governed by their respective privacy policies).

## Uninstallation
Remove Mimora cleanly via **Windows Settings → Apps → Installed apps → Mimora → Uninstall**.

For security reporting, see [SECURITY.md](SECURITY.md).
