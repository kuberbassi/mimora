import { LegalShell } from "./PrivacyPage";

export function TermsPage() {
  return (
    <LegalShell
      badge="Terms of Service"
      title="Mimora Terms of Service"
      updatedAt="December 31, 2026"
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">1. Acceptance of Terms</h2>
        <p>
          By downloading, installing, or using Mimora (distributed at{" "}
          <a href="https://mimora.kuberbassi.com" className="text-violet-300 hover:underline">
            mimora.kuberbassi.com
          </a>{" "}
          and{" "}
          <a
            href="https://github.com/kuberbassi/mimora"
            target="_blank"
            rel="noopener noreferrer"
            className="text-violet-300 hover:underline"
          >
            github.com/kuberbassi/mimora
          </a>
          ), you agree to these Terms of Service.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">2. License &amp; Intended Use</h2>
        <p>
          Mimora is free, open-source software licensed under the{" "}
          <a
            href="https://github.com/kuberbassi/mimora/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            className="text-violet-300 hover:underline"
          >
            GNU General Public License v3.0 (GPL-3.0-only)
          </a>{" "}
          for personal desktop reaction management on Windows 11. You may organize local media you own or have permission to store, import custom GIFs and video clips, and save bookmark references to third-party reaction providers.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">3. User Content &amp; Third-Party Services</h2>
        <ul className="list-disc pl-5 space-y-1.5 text-white/70">
          <li>
            You are responsible for the custom media files and links you import into Mimora and for complying with applicable copyright and platform rules when sharing them.
          </li>
          <li>
            KLIPY Discover results are provided by KLIPY and subject to the{" "}
            <a
              href="https://klipy.com/support/api-terms"
              target="_blank"
              rel="noopener noreferrer"
              className="text-violet-300 hover:underline"
            >
              KLIPY API Terms
            </a>
            . Mimora stores favourites as URL bookmark references.
          </li>
          <li>
            Optional Google Drive cloud backup stores your backup archive inside your own Google account&apos;s <code className="text-xs text-white/85">appDataFolder</code> and is subject to your Google account terms and storage quota.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">4. Backups &amp; Disclaimer</h2>
        <p>
          Mimora is provided &quot;as is&quot;, without warranties of any kind, express or implied. While Mimora provides local snapshots, portable ZIP exports, and optional Google Drive sync, you are encouraged to keep independent copies of irreplaceable media. Neither Mimora nor its author shall be liable for indirect, incidental, or consequential damages resulting from use of the software or third-party service outages.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">5. Changes &amp; Contact</h2>
        <p>
          These terms may be updated as Mimora evolves. Questions can be directed to{" "}
          <a href="mailto:me@kuberbassi.com" className="text-violet-300 hover:underline">
            me@kuberbassi.com
          </a>
          .
        </p>
      </section>
    </LegalShell>
  );
}
