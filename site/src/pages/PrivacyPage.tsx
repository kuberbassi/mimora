import type { ReactNode } from "react";
import { ArrowLeft, ShieldCheck } from "@phosphor-icons/react";
import mimoraLogo from "../assets/mimora-squircle.png";
import { Footer } from "../components/Footer";

export function LegalShell({
  badge,
  title,
  updatedAt,
  children,
}: {
  badge: string;
  title: string;
  updatedAt: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#080612] text-white">
      <div
        className="pointer-events-none fixed -top-44 left-1/4 h-[34rem] w-[34rem] rounded-full opacity-80"
        style={{
          background:
            "radial-gradient(circle, rgba(124, 58, 237, 0.22) 0%, rgba(124, 58, 237, 0) 70%)",
        }}
      />
      <div
        className="pointer-events-none fixed bottom-0 -right-32 h-[28rem] w-[28rem] rounded-full opacity-70"
        style={{
          background:
            "radial-gradient(circle, rgba(99, 102, 241, 0.16) 0%, rgba(99, 102, 241, 0) 70%)",
        }}
      />

      <header className="sticky top-0 z-50 px-4 pt-3">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between rounded-full liquid-popover px-4">
          <a href="/" className="flex items-center gap-2.5">
            <img
              src={mimoraLogo}
              alt="Mimora"
              className="h-8 w-8 rounded-[22%] shadow-md shadow-violet-600/30 ring-1 ring-white/20 object-cover"
            />
            <span className="text-sm font-semibold tracking-tight text-white">Mimora</span>
          </a>

          <a
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full liquid-pill px-3.5 py-1.5 text-xs font-medium text-white/85 hover:text-white"
          >
            <ArrowLeft size={14} weight="bold" />
            <span>Back to Home</span>
          </a>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-5 pt-12 pb-20">
        <div className="mb-8 space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full liquid-bar px-3 py-1 text-[11px] font-medium text-violet-200">
            <ShieldCheck size={13} weight="duotone" className="text-violet-300" />
            {badge}
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{title}</h1>
          <p className="text-xs text-white/45">Last updated: {updatedAt}</p>
        </div>

        <article className="liquid-surface min-w-0 max-w-full space-y-6 rounded-3xl p-4 text-sm leading-relaxed text-white/75 [overflow-wrap:anywhere] sm:p-8">
          {children}
        </article>
      </main>

      <Footer />
    </div>
  );
}

export function PrivacyPage() {
  return (
    <LegalShell
      badge="Privacy Policy"
      title="Mimora Privacy Policy"
      updatedAt="December 31, 2026"
    >
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">1. Overview</h2>
        <p>
          Mimora is a local-first Windows 11 desktop application developed by Kuber Bassi (
          <a href="https://mimora.kuberbassi.com" className="text-violet-300 hover:underline">
            mimora.kuberbassi.com
          </a>
          ). Your library database, tags, moods, collections, and imported reaction media live on your device inside Windows AppData. Mimora does not operate a developer-hosted user database, analytics tracker, or telemetry server.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">2. Google Drive API &amp; User Data</h2>
        <p>
          If you optionally connect Google Drive in Mimora Settings to enable cloud backup and restore, Mimora requests only these limited, non-sensitive OAuth 2.0 scopes:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-white/70">
          <li>
            <code className="inline-block max-w-full break-all rounded bg-white/10 px-1.5 py-0.5 text-xs text-violet-200">
              https://www.googleapis.com/auth/drive.appdata
            </code>{" "}
            : Grants read and write access exclusively to Mimora&apos;s hidden application data folder (<code className="text-xs text-white/85">appDataFolder</code>). Mimora cannot see, list, read, modify, or delete any other files or folders in your Google Drive.
          </li>
          <li>
            <code className="inline-block max-w-full break-all rounded bg-white/10 px-1.5 py-0.5 text-xs text-violet-200">
              https://www.googleapis.com/auth/userinfo.email
            </code>{" "}
            : Used solely to display which Google account is currently connected in Mimora Settings.
          </li>
        </ul>
        <p>
          <strong>What Mimora stores in Google Drive:</strong> Only your Mimora backup archive (<code className="text-xs text-white/85">mimora-cloud-backup.zip</code>) and backup manifest (<code className="text-xs text-white/85">mimora-cloud-manifest.json</code>), containing your local reaction media files, KLIPY bookmark URL references, titles, moods, collections, favourites, and non-sensitive app preferences.
        </p>
        <p>
          <strong>Local credential protection:</strong> Your Google OAuth refresh token is encrypted locally on your Windows device using Windows Data Protection API (DPAPI) and never leaves your computer except directly to Google&apos;s official OAuth and Drive API endpoints over HTTPS.
        </p>
        <p className="rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 text-xs text-violet-100">
          <strong>Google API Services User Data Policy Compliance:</strong> Mimora&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-white"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. Mimora does not sell, share, or use Google user data for advertising, profiling, or training AI/ML models.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">3. Revoking Access &amp; Deleting Backups</h2>
        <p>
          You can disconnect Google Drive at any time from <strong>Settings -&gt; Google Drive Cloud Backup</strong> in Mimora. You may also revoke Mimora&apos;s access and delete its hidden app data directly from your{" "}
          <a
            href="https://myaccount.google.com/permissions"
            target="_blank"
            rel="noopener noreferrer"
            className="text-violet-300 hover:underline"
          >
            Google Account Permissions
          </a>{" "}
          or Google Drive settings (&quot;Manage apps&quot;).
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">4. KLIPY Search &amp; Third-Party Links</h2>
        <p>
          When you use Discover, Mimora sends your search query and an app-generated customer ID directly to KLIPY&apos;s API (<code className="text-xs text-white/85">api.klipy.com</code>) to fetch results. Using or favouriting a KLIPY GIF saves a local bookmark reference to its original KLIPY CDN URL for the Recent tab. Update checks query GitHub Releases (<code className="text-xs text-white/85">api.github.com</code>).
        </p>
        <p>
          Google Drive backups are standard ZIP and JSON files. Mimora does not encrypt the backup archive; it is stored in your Google account and subject to your account security settings.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-white">5. Contact</h2>
        <p>
          For privacy questions or data deletion inquiries, contact Kuber Bassi at{" "}
          <a href="mailto:me@kuberbassi.com" className="text-violet-300 hover:underline">
            me@kuberbassi.com
          </a>
          .
        </p>
      </section>
    </LegalShell>
  );
}
