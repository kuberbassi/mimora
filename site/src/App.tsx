import { useEffect, useRef } from "react";
import Lenis from "lenis";
import { motion, MotionConfig, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight,
  CloudRain,
  Coffee,
  Confetti,
  Cpu,
  Crosshair,
  Eye,
  Fire,
  GithubLogo,
  HandWaving,
  Heart,
  Lightning,
  MoonStars,
  PersonSimple,
  Skull,
  SmileyAngry,
  SmileyWink,
  Tag,
} from "@phosphor-icons/react";
import mimoraLogo from "./assets/mimora-squircle.png";
import { Footer } from "./components/Footer";
import { ProductMockups } from "./components/ProductMockups";
import { Windows11Icon } from "./components/WindowsIcon";
import { useLatestRelease } from "./hooks/useLatestRelease";

const MOOD_CHIPS = [
  { label: "Laugh", color: "text-amber-300", Icon: SmileyWink },
  { label: "Fun", color: "text-emerald-300", Icon: Confetti },
  { label: "Hype", color: "text-orange-300", Icon: Fire },
  { label: "Love", color: "text-rose-300", Icon: Heart },
  { label: "Rage", color: "text-red-400", Icon: SmileyAngry },
  { label: "Shock", color: "text-cyan-300", Icon: Lightning },
  { label: "Shade", color: "text-violet-300", Icon: Eye },
  { label: "Serious", color: "text-indigo-300", Icon: Crosshair },
  { label: "Tired", color: "text-slate-300", Icon: MoonStars },
  { label: "Relax", color: "text-lime-300", Icon: Coffee },
  { label: "Dead", color: "text-zinc-300", Icon: Skull },
  { label: "Sad", color: "text-sky-300", Icon: CloudRain },
  { label: "Reply", color: "text-teal-300", Icon: HandWaving },
  { label: "Me IRL", color: "text-fuchsia-300", Icon: PersonSimple },
  { label: "General", color: "text-white/70", Icon: Tag },
];

const SHORTCUT_ITEMS = [
  { keys: ["Ctrl", "Shift", "G"], label: "Toggle Quick Picker" },
  { keys: ["/"], label: "Focus Search" },
  { keys: ["Tab"], label: "Switch Scope" },
  { keys: ["1", "-", "9"], label: "Stage Mood" },
  { keys: ["Enter"], label: "Copy & Auto-Paste" },
  { keys: ["Esc"], label: "Dismiss Overlay" },
];

export default function App() {
  const release = useLatestRelease();
  const lenisRef = useRef<Lenis | null>(null);
  const showcaseRef = useRef<HTMLDivElement | null>(null);

  const { scrollYProgress } = useScroll({
    target: showcaseRef,
    offset: ["start end", "center center"],
  });
  const showcaseScale = useTransform(scrollYProgress, [0, 1], [0.96, 1]);
  const showcaseY = useTransform(scrollYProgress, [0, 1], [24, 0]);

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(el, { offset: -88 });
    } else {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen overflow-x-clip bg-[#080612] text-white">
        {/* Ambient Violet Glow Field */}
        <div
          className="pointer-events-none fixed -top-44 left-1/4 h-[34rem] w-[34rem] rounded-full opacity-80"
          style={{
            background:
              "radial-gradient(circle, rgba(124, 58, 237, 0.24) 0%, rgba(124, 58, 237, 0) 70%)",
          }}
        />
        <div
          className="pointer-events-none fixed top-1/3 -right-32 h-[30rem] w-[30rem] rounded-full opacity-75"
          style={{
            background:
              "radial-gradient(circle, rgba(192, 38, 211, 0.16) 0%, rgba(192, 38, 211, 0) 70%)",
          }}
        />
        <div
          className="pointer-events-none fixed bottom-0 -left-32 h-[28rem] w-[28rem] rounded-full opacity-70"
          style={{
            background:
              "radial-gradient(circle, rgba(99, 102, 241, 0.18) 0%, rgba(99, 102, 241, 0) 70%)",
          }}
        />

        {/* Navbar */}
        <header className="sticky top-0 z-50 px-4 pt-3">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full liquid-popover px-4">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("top");
              }}
              className="flex items-center gap-2.5"
            >
              <img
                src={mimoraLogo}
                alt="Mimora"
                className="h-8 w-8 rounded-[22%] shadow-md shadow-violet-600/30 ring-1 ring-white/20 object-cover"
              />
              <span className="text-sm font-semibold tracking-tight text-white">Mimora</span>
            </a>

            <nav className="hidden md:flex items-center gap-1 text-xs font-medium text-white/65">
              {[
                { id: "showcase", label: "Preview" },
                { id: "engine", label: "Engine" },
                { id: "controls", label: "Controls" },
              ].map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => scrollTo(link.id)}
                  className="rounded-full px-3.5 py-1.5 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  {link.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-2">
              <a
                href="https://github.com/kuberbassi/mimora"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Mimora on GitHub"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full liquid-pill text-white/80 hover:text-white"
              >
                <GithubLogo size={16} weight="duotone" />
              </a>
              <a
                href={release.setupUrl}
                aria-label={release.version ? `Download Mimora for Windows 11, version ${release.version}` : "Download latest Mimora for Windows 11"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full liquid-pill-active text-xs font-semibold text-white sm:h-auto sm:w-auto sm:gap-2 sm:px-3.5 sm:py-1.5"
              >
                <Windows11Icon size={13} />
                <span className="hidden sm:inline">Download</span>
              </a>
            </div>
          </div>
        </header>

        <main id="top" className="relative z-10">
          {/* Hero */}
          <section className="mx-auto max-w-6xl px-5 pt-16 pb-12 sm:pt-24 sm:pb-16 text-center">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="inline-flex items-center gap-2 rounded-full liquid-bar px-3.5 py-1 text-[11px] font-medium text-violet-200/90"
            >
              <Windows11Icon size={12} className="text-violet-300" />
              <span>Windows 11</span>
              <span aria-hidden="true" className="text-white/30">|</span>
              <span>{release.version ? `v${release.version}` : "Latest"}</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto mt-6 max-w-4xl text-[clamp(2rem,9.5vw,3rem)] font-bold tracking-[-0.045em] leading-[1.02] text-white sm:text-7xl sm:leading-[0.96] lg:text-[5.5rem]"
            >
              All your reactions.
              <br />
              <span className="bg-gradient-to-r from-violet-200 via-fuchsia-200 to-indigo-200 bg-clip-text text-transparent">
                One hotkey away.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto mt-5 max-w-xl text-sm sm:text-base text-white/60"
            >
              A local-first reaction library for Windows 11, with a global hotkey picker, app-aware sharing, and portable backups.
            </motion.p>

            {/* Primary Download & GitHub CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto mt-8 grid w-full max-w-xs grid-cols-1 gap-3 sm:flex sm:w-auto sm:max-w-none sm:items-center sm:justify-center"
            >
              <a
                href={release.setupUrl}
                className="group inline-flex h-12 w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-full liquid-pill-active px-4 text-sm font-semibold text-white sm:h-auto sm:w-auto sm:px-6 sm:py-3"
              >
                <Windows11Icon size={16} className="shrink-0" />
                <span>Download for Windows 11</span>
                <span className="hidden rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-medium text-violet-100 sm:inline-flex">
                  {release.version ? `v${release.version} | ${release.setupSizeLabel}` : release.setupSizeLabel}
                </span>
              </a>

              <a
                href="https://github.com/kuberbassi/mimora"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full liquid-pill px-5 text-sm font-medium text-white/90 hover:text-white sm:h-auto sm:w-auto sm:py-3"
              >
                <GithubLogo size={17} weight="duotone" />
                <span>GitHub</span>
              </a>
            </motion.div>

            {/* Minimal Spec Strip */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.28 }}
              className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] font-medium text-white/45 sm:gap-x-5"
            >
              <span className="inline-flex items-center gap-1.5">
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/80">
                  Ctrl + Shift + G
                </kbd>
                Quick Picker
              </span>
              <span aria-hidden="true" className="hidden sm:inline">|</span>
              <span>SQLite Local Vault</span>
              <span aria-hidden="true" className="hidden sm:inline">|</span>
              <span>Optional Tray Startup</span>
            </motion.div>
          </section>

          {/* Interactive Product Mockups */}
          <section id="showcase" ref={showcaseRef} className="mx-auto max-w-6xl px-5 pb-20">
            <motion.div style={{ scale: showcaseScale, y: showcaseY }}>
              <ProductMockups />
            </motion.div>
          </section>

          {/* Visual Feature Bento */}
          <section id="engine" className="mx-auto max-w-6xl px-5 pb-20">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* App-Aware Routing Visual */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.45 }}
                className="liquid-surface rounded-3xl p-4 space-y-5 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">App-Aware Paste</span>
                  <span className="rounded-full liquid-bar px-2.5 py-0.5 text-[10px] text-violet-200">
                    Auto Target Detection
                  </span>
                </div>

                <div className="space-y-2">
                  {[
                    { app: "Discord", format: "Link when available", badge: "Smart" },
                    { app: "WhatsApp / Telegram", format: "MP4 attachment", badge: "FFmpeg" },
                    { app: "Other apps", format: "Media file or link", badge: "Clipboard" },
                  ].map((row) => (
                    <div
                      key={row.app}
                      className="grid grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)] items-center gap-x-2 rounded-2xl liquid-card px-3 py-2.5 text-xs sm:grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)] sm:gap-x-3 sm:px-4"
                    >
                      <span className="min-w-0 font-medium text-white/90">{row.app}</span>
                      <ArrowRight aria-hidden="true" size={13} className="mx-auto shrink-0 text-violet-300/70" />
                      <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
                        <span className="text-right text-white/65">{row.format}</span>
                        <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                          {row.badge}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>

              {/* 15 Zero-AI Moods Visual */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.45, delay: 0.06 }}
                className="liquid-surface rounded-3xl p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">15 Moods</span>
                  <span className="rounded-full liquid-bar px-2.5 py-0.5 text-[10px] text-violet-200">
                    Offline Tokenizer
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {MOOD_CHIPS.map((m) => {
                    const Icon = m.Icon;
                    return (
                      <span
                        key={m.label}
                        className="inline-flex items-center gap-1.5 rounded-full liquid-pill px-3 py-1 text-[11px] font-medium text-white/85"
                      >
                        <Icon size={12} weight="duotone" className={m.color} />
                        {m.label}
                      </span>
                    );
                  })}
                </div>
              </motion.div>

              {/* Picker lifecycle */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.45, delay: 0.1 }}
                className="liquid-surface rounded-3xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">Ready when you need it</span>
                  <Cpu size={16} weight="duotone" className="text-violet-300" />
                </div>
                <p className="text-sm leading-relaxed text-white/60">
                  The picker opens on demand and can reuse a recently hidden window. When idle, Mimora reduces WebView resource use and eventually closes it. Optional startup keeps the app in the tray.
                </p>
              </motion.div>

              {/* Quick Controls Grid */}
              <motion.div
                id="controls"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.45, delay: 0.14 }}
                className="liquid-surface rounded-3xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">Keyboard Controls</span>
                  <span className="text-[11px] text-white/45">No mouse required</span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SHORTCUT_ITEMS.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-2 rounded-2xl liquid-card px-3 py-2"
                    >
                      <span className="text-[11px] text-white/70">{item.label}</span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {item.keys.map((k, idx) =>
                          k === "-" ? (
                            <span key={idx} className="text-[10px] text-white/35 px-0.5">
                              -
                            </span>
                          ) : (
                            <kbd
                              key={idx}
                              className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/90 border border-white/12"
                            >
                              {k}
                            </kbd>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            </div>
          </section>

          <section className="mx-auto max-w-6xl px-5 pb-20">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="liquid-surface rounded-3xl p-6 space-y-3">
                <h2 className="text-lg font-semibold text-white">Your library, backed up</h2>
                <p className="text-sm leading-relaxed text-white/60">Organize imported GIFs, videos, images, and links with tags and collections. Export a portable ZIP with available media and library data, or optionally sync it to Google Drive. Restore validates archived media; missing files are reported when exporting.</p>
              </div>
              <div className="liquid-surface rounded-3xl p-6 space-y-3">
                <h2 className="text-lg font-semibold text-white">Discover with KLIPY</h2>
                <p className="text-sm leading-relaxed text-white/60">Search KLIPY online and save favourites as local bookmarks to provider media. Remote previews and retrieval need a connection. For WhatsApp and Telegram, Mimora can prepare a temporary MP4 attachment, with a link fallback.</p>
              </div>
            </div>
          </section>

          {/* Bottom Direct Download CTA */}
          <section className="mx-auto max-w-4xl px-5 pb-20 text-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.45 }}
              className="liquid-shell rounded-[28px] px-6 py-10 sm:px-10"
            >
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-4xl">
                Ready for Windows 11.
              </h2>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <a
                  href={release.setupUrl}
                  className="inline-flex items-center gap-2.5 rounded-full liquid-pill-active px-6 py-3 text-sm font-semibold text-white"
                >
                  <Windows11Icon size={16} />
                  <span>{release.version ? `Download Mimora v${release.version}` : "Download latest Mimora"}</span>
                </a>
                <a
                  href={release.msiUrl}
                  className="inline-flex items-center gap-1.5 rounded-full liquid-pill px-4 py-3 text-xs font-medium text-white/80 hover:text-white"
                >
                  MSI Installer
                </a>
              </div>
            </motion.div>
          </section>
        </main>

        <Footer />
      </div>
    </MotionConfig>
  );
}
