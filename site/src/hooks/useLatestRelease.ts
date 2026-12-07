import { useEffect, useState } from "react";

export interface LatestRelease {
  version: string;
  setupUrl: string;
  msiUrl: string;
  releaseUrl: string;
  setupSizeLabel: string;
}

const FALLBACK_VERSION = "0.1.10";
const FALLBACK: LatestRelease = {
  version: FALLBACK_VERSION,
  setupUrl: `https://github.com/kuberbassi/mimora/releases/download/v${FALLBACK_VERSION}/Mimora_${FALLBACK_VERSION}_x64-setup.exe`,
  msiUrl: `https://github.com/kuberbassi/mimora/releases/download/v${FALLBACK_VERSION}/Mimora_${FALLBACK_VERSION}_x64_en-US.msi`,
  releaseUrl: "https://github.com/kuberbassi/mimora/releases/latest",
  setupSizeLabel: "4.2 MB",
};

interface GitHubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

export function useLatestRelease(): LatestRelease {
  const [release, setRelease] = useState<LatestRelease>(() => {
    try {
      const cached = sessionStorage.getItem("mimora.latestRelease");
      if (cached) return JSON.parse(cached) as LatestRelease;
    } catch {
      // Ignore storage failures
    }
    return FALLBACK;
  });

  useEffect(() => {
    let active = true;
    fetch("https://api.github.com/repos/kuberbassi/mimora/releases/latest")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || typeof data.tag_name !== "string") return;
        const version = data.tag_name.replace(/^v/i, "");
        const assets = (Array.isArray(data.assets) ? data.assets : []) as GitHubAsset[];
        const setupAsset = assets.find((a) => a.name.toLowerCase().endsWith("-setup.exe"));
        const msiAsset = assets.find((a) => a.name.toLowerCase().endsWith(".msi"));
        const next: LatestRelease = {
          version,
          setupUrl: setupAsset?.browser_download_url ?? data.html_url ?? FALLBACK.setupUrl,
          msiUrl: msiAsset?.browser_download_url ?? data.html_url ?? FALLBACK.msiUrl,
          releaseUrl: data.html_url ?? FALLBACK.releaseUrl,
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
