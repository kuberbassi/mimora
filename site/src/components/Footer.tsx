import { useEffect, useState } from "react";
import { Copyright, EnvelopeSimple, GithubLogo } from "@phosphor-icons/react";

const COPYRIGHT_START_YEAR = 2026;

function getAutoCopyrightRange(currentYear = new Date().getFullYear()): string {
  if (currentYear <= COPYRIGHT_START_YEAR) return String(COPYRIGHT_START_YEAR);
  return `${COPYRIGHT_START_YEAR}-${String(currentYear).slice(-2)}`;
}

export function Footer() {
  const [years, setYears] = useState(getAutoCopyrightRange);

  useEffect(() => {
    let timeoutId = 0;
    const refreshYears = () => setYears(getAutoCopyrightRange());
    const scheduleYearUpdate = () => {
      const nextYear = new Date(new Date().getFullYear() + 1, 0, 1);
      timeoutId = window.setTimeout(() => {
        refreshYears();
        scheduleYearUpdate();
      }, Math.max(1, nextYear.getTime() - Date.now() + 50));
    };

    window.addEventListener("focus", refreshYears);
    document.addEventListener("visibilitychange", refreshYears);
    scheduleYearUpdate();
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener("focus", refreshYears);
      document.removeEventListener("visibilitychange", refreshYears);
    };
  }, []);

  return (
    <footer className="relative z-10 border-t border-white/[0.08]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-7 sm:flex-row">
        <div className="flex items-center gap-2 text-xs text-white/55">
          <Copyright size={15} weight="regular" className="text-white/50 shrink-0" />
          <span aria-label={`Copyright ${years.replace("-", " through 20")}`}>
            {years}
          </span>
          <a
            href="https://kuberbassi.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-white/85 transition-colors hover:text-violet-300"
          >
            Kuber Bassi
          </a>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <nav aria-label="Legal" className="flex items-center gap-3 text-xs text-white/55 mr-1">
            <a href="/privacy/" className="transition-colors hover:text-violet-300">
              Privacy Policy
            </a>
            <span aria-hidden="true" className="text-white/20">·</span>
            <a href="/terms/" className="transition-colors hover:text-violet-300">
              Terms of Service
            </a>
          </nav>

          <a
            href="https://github.com/kuberbassi/mimora"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Mimora GitHub Repository"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full liquid-pill text-white/75 hover:text-white"
          >
            <GithubLogo size={17} weight="duotone" />
          </a>
          <a
            href="mailto:me@kuberbassi.com"
            aria-label="Email Kuber Bassi"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full liquid-pill text-white/75 hover:text-white"
          >
            <EnvelopeSimple size={17} weight="duotone" />
          </a>
        </div>
      </div>
    </footer>
  );
}
