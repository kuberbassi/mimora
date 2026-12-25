import { useEffect, useState } from "react";

export interface LatestRelease {
  version: string;
  setupUrl: string;
  msiUrl: string;
  releaseUrl: string;
  setupSizeLabel: string;
}

const REPO = "kuberbassi/mimora";
const FALLBACK_URL = `https://github.com/${REPO}/releases/latest`;
const FALLBACK: LatestRelease = {
  version: "",
  setupUrl: FALLBACK_URL,
  msiUrl: FALLBACK_URL,
  releaseUrl: FALLBACK_URL,
  setupSizeLabel: "Latest",
};

interface GitHubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

function trustedAssetUrl(asset?: GitHubAsset): string | null {
  if (!asset || typeof asset.browser_download_url !== "string") return null;
  try {
    const url = new URL(asset.browser_download_url);
    return url.origin === "https://github.com" &&
      url.pathname.startsWith(`/${REPO}/releases/download/`)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function pickAsset(assets: GitHubAsset[], patterns: RegExp[]): GitHubAsset | undefined {
  for (const pattern of patterns) {
    const match = assets.find((a) => pattern.test(a.name || "") && trustedAssetUrl(a));
    if (match) return match;
  }
  return undefined;
}

export function useLatestRelease(): LatestRelease {
  const [release, setRelease] = useState<LatestRelease>(() => {
    try {
      const cached = sessionStorage.getItem("mimora.latestRelease");
      if (cached) {
        const parsed = JSON.parse(cached) as LatestRelease;
        if (parsed && typeof parsed.setupUrl === "string" && parsed.setupUrl.startsWith("https://github.com/")) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage failures
    }
    return FALLBACK;
  });

  useEffect(() => {
    let active = true;
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || typeof data.tag_name !== "string") return;
        const version = data.tag_name.replace(/^v/i, "");
        const assets = (Array.isArray(data.assets) ? data.assets : []) as GitHubAsset[];
        const setupAsset = pickAsset(assets, [/-windows-x64-setup\.exe$/i, /-setup\.exe$/i]);
        const msiAsset = pickAsset(assets, [/-windows-x64\.msi$/i, /\.msi$/i]);
        const releaseUrl =
          typeof data.html_url === "string" && data.html_url.startsWith(`https://github.com/${REPO}/releases/`)
            ? data.html_url
            : FALLBACK_URL;
        const next: LatestRelease = {
          version,
          setupUrl: trustedAssetUrl(setupAsset) ?? releaseUrl,
          msiUrl: trustedAssetUrl(msiAsset) ?? releaseUrl,
          releaseUrl,
          setupSizeLabel: setupAsset?.size
            ? `${(setupAsset.size / (1024 * 1024)).toFixed(1)} MB`
            : FALLBACK.setupSizeLabel,
        };
        setRelease(next);
        try {
          sessionStorage.setItem("mimora.latestRelease", JSON.stringify(next));
        } catch {
          // Ignore storage failures
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return release;
}
