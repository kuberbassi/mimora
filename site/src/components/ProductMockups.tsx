import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CaretDown,
  Check,
  Clock,
  CloudRain,
  Coffee,
  Confetti,
  Copy,
  Crosshair,
  Eye,
  FilmStrip,
  Fire,
  FolderPlus,
  GearSix,
  Globe,
  HandWaving,
  HardDrives,
  Heart,
  Keyboard,
  Lightning,
  LinkSimple,
  MagnifyingGlass,
  Minus,
  MoonStars,
  PersonSimple,
  Queue,
  Skull,
  SmileyAngry,
  SmileyWink,
  SquaresFour,
  Stack,
  Tag,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import mimoraLogo from "../assets/mimora-squircle.png";
import poweredByKlipy from "../assets/powered-by-klipy.svg";

type MockupTab = "library" | "picker" | "triage" | "discover";

interface MockClip {
  id: string;
  title: string;
  universe: "anime_cartoon" | "live_meme";
  vibeId: string;
  vibeLabel: string;
  gradient: string;
  badge?: string;
  fav?: boolean;
}

const MOOD_LIST = [
  { id: "laugh", label: "Laugh", color: "text-amber-300", Icon: SmileyWink },
  { id: "fun", label: "Fun", color: "text-emerald-300", Icon: Confetti },
  { id: "hype", label: "Hype", color: "text-orange-300", Icon: Fire },
  { id: "love", label: "Love", color: "text-rose-300", Icon: Heart },
  { id: "rage", label: "Rage", color: "text-red-400", Icon: SmileyAngry },
  { id: "shock", label: "Shock", color: "text-cyan-300", Icon: Lightning },
  { id: "sarcasm", label: "Shade", color: "text-violet-300", Icon: Eye },
  { id: "serious", label: "Serious", color: "text-indigo-300", Icon: Crosshair },
  { id: "tired", label: "Tired", color: "text-slate-300", Icon: MoonStars },
  { id: "relax", label: "Relax", color: "text-lime-300", Icon: Coffee },
  { id: "dead", label: "Dead", color: "text-zinc-300", Icon: Skull },
  { id: "sad", label: "Sad", color: "text-sky-300", Icon: CloudRain },
  { id: "reply", label: "Reply", color: "text-teal-300", Icon: HandWaving },
  { id: "me_irl", label: "Me IRL", color: "text-fuchsia-300", Icon: PersonSimple },
  { id: "general", label: "General", color: "text-white/60", Icon: Tag },
] as const;

const SAMPLE_CLIPS: MockClip[] = [
  {
    id: "clip-1",
    title: "Afternoon Tea Chill",
    universe: "anime_cartoon",
    vibeId: "relax",
    vibeLabel: "Relax",
    gradient: "from-emerald-950/90 via-teal-900/55 to-amber-900/50",
    badge: "GIF",
    fav: true,
  },
  {
    id: "clip-2",
    title: "Anime Skeletons Staring",
    universe: "anime_cartoon",
    vibeId: "dead",
    vibeLabel: "Dead",
    gradient: "from-zinc-900/95 via-slate-800/65 to-violet-950/60",
    badge: "WebP",
    fav: true,
  },
  {
    id: "clip-3",
    title: "Hollow Purple Aura",
    universe: "anime_cartoon",
    vibeId: "hype",
    vibeLabel: "Hype",
    gradient: "from-violet-950/95 via-fuchsia-800/60 to-indigo-900/70",
    badge: "MP4",
    fav: true,
  },
  {
    id: "clip-4",
    title: "Late Night Coding",
    universe: "live_meme",
    vibeId: "me_irl",
    vibeLabel: "Me IRL",
    gradient: "from-indigo-950/95 via-purple-900/55 to-cyan-900/50",
    badge: "GIF",
  },
  {
    id: "clip-5",
    title: "Skill Issue Smug",
    universe: "anime_cartoon",
    vibeId: "sarcasm",
    vibeLabel: "Shade",
    gradient: "from-slate-900/95 via-violet-900/50 to-zinc-800/70",
    badge: "GIF",
    fav: true,
  },
  {
    id: "clip-6",
    title: "M4 Competition Drift",
    universe: "live_meme",
    vibeId: "hype",
    vibeLabel: "Hype",
    gradient: "from-orange-950/90 via-rose-900/50 to-zinc-900/80",
    badge: "MP4",
  },
  {
    id: "clip-7",
    title: "Umaru Sleep Cozy",
    universe: "anime_cartoon",
    vibeId: "tired",
    vibeLabel: "Tired",
    gradient: "from-amber-950/85 via-purple-900/50 to-slate-900/85",
    badge: "WebP",
  },
  {
    id: "clip-8",
    title: "Deku Dark Rage",
    universe: "anime_cartoon",
    vibeId: "rage",
    vibeLabel: "Rage",
    gradient: "from-rose-950/95 via-red-900/60 to-black/80",
    badge: "GIF",
  },
  {
    id: "clip-9",
    title: "Chill Guy Vibes",
    universe: "live_meme",
    vibeId: "relax",
    vibeLabel: "Relax",
    gradient: "from-lime-950/85 via-emerald-900/50 to-slate-900/85",
    badge: "MP4",
    fav: true,
  },
  {
    id: "clip-10",
    title: "Regulus Shrug",
    universe: "anime_cartoon",
    vibeId: "laugh",
    vibeLabel: "Laugh",
    gradient: "from-slate-900/95 via-indigo-900/55 to-purple-950/80",
    badge: "GIF",
  },
];

const KLIPY_CLIPS = [
  { id: "k-1", title: "PA-san Chill Guitar", tag: "Bocchi", gradient: "from-violet-950 via-indigo-900/60 to-slate-900" },
  { id: "k-2", title: "Frieren Cozy Morning", tag: "Anime", gradient: "from-teal-950 via-emerald-900/55 to-slate-900" },
  { id: "k-3", title: "Coffin Dance Classic", tag: "Dead", gradient: "from-zinc-900 via-slate-800/70 to-amber-950/50" },
  { id: "k-4", title: "Cat Headbang Beat", tag: "Fun", gradient: "from-fuchsia-950 via-purple-900/60 to-slate-900" },
  { id: "k-5", title: "Shocked Enel Face", tag: "Shock", gradient: "from-cyan-950 via-sky-900/55 to-slate-900" },
  { id: "k-6", title: "Gintama Laughing", tag: "Laugh", gradient: "from-amber-950 via-orange-900/50 to-slate-900" },
  { id: "k-7", title: "Snorlax Nap Time", tag: "Tired", gradient: "from-slate-900 via-indigo-950/70 to-teal-950/60" },
  { id: "k-8", title: "Yuru Camp Tea", tag: "Relax", gradient: "from-lime-950 via-emerald-900/50 to-slate-900" },
  { id: "k-9", title: "Vergil Plastic Chair", tag: "Serious", gradient: "from-indigo-950 via-slate-900 to-cyan-950/60" },
  { id: "k-10", title: "GG Fireworks", tag: "Hype", gradient: "from-rose-950 via-amber-900/50 to-slate-900" },
];

const TRIAGE_QUEUE = [
  { id: "tr-1", title: "Regulus Corneas", file: "regulus-corneas-cb31754d.gif", gradient: "from-slate-900 via-violet-950/70 to-indigo-950", suggested: "laugh" },
  { id: "tr-2", title: "Chill Guy Sunset", file: "chill-guy-my-new-character.mp4", gradient: "from-lime-950 via-emerald-900/55 to-slate-900", suggested: "relax" },
  { id: "tr-3", title: "Anime Skeletons Staring", file: "anime-skeletons-staring.webp", gradient: "from-zinc-900 via-slate-800 to-purple-950", suggested: "dead" },
];

function MockTileArt({
  clip,
  starred,
  copied,
  onToggleStar,
  onCopy,
}: {
  clip: MockClip;
  starred: boolean;
  copied: boolean;
  onToggleStar: () => void;
  onCopy: () => void;
}) {
  const mood = MOOD_LIST.find((m) => m.id === clip.vibeId);
  const MoodIcon = mood?.Icon ?? Tag;

  return (
    <div
      onClick={onCopy}
      className="group relative min-w-0 aspect-[4/3] overflow-hidden rounded-2xl liquid-card cursor-pointer transition-transform duration-200 hover:-translate-y-0.5"
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${clip.gradient}`} />
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          background:
            "radial-gradient(circle at 28% 24%, rgba(255,255,255,0.16), transparent 55%)",
        }}
      />

      {/* Centered reaction watermark badge */}
      <div className="relative z-10 flex h-full flex-col justify-between p-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white/90 border border-white/12">
            <MoodIcon size={10} weight="fill" className={mood?.color ?? "text-violet-300"} />
            {clip.vibeLabel}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar();
            }}
            aria-label={`Favorite ${clip.title}`}
            className={`rounded-full p-1 transition-all ${
              starred
                ? "bg-rose-500 text-white shadow-md shadow-rose-500/40"
                : "bg-black/50 text-white/55 opacity-0 group-hover:opacity-100 hover:text-white"
            }`}
          >
            <Heart size={10} weight={starred ? "fill" : "bold"} />
          </button>
        </div>

        <div className="flex items-end justify-between gap-1.5">
          <p className="truncate text-[11px] font-medium text-white/90 drop-shadow">
            {clip.title}
          </p>
          {clip.badge && (
            <span className="shrink-0 rounded-md bg-white/12 px-1.5 py-0.5 text-[9px] font-semibold text-white/75">
              {clip.badge}
            </span>
          )}
        </div>
      </div>

      {copied && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-violet-600/40 backdrop-blur-[2px]">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/85 px-2.5 py-1 text-[10px] font-semibold text-white border border-white/20">
            <Check size={11} weight="bold" className="text-emerald-300" />
            Copied
          </span>
        </div>
      )}
    </div>
  );
}

export function ProductMockups() {
  const [tab, setTab] = useState<MockupTab>("library");
  const [universe, setUniverse] = useState<"all" | "anime_cartoon" | "live_meme">("all");
  const [moodFilter, setMoodFilter] = useState<string>("all");
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [favMap, setFavMap] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(SAMPLE_CLIPS.map((c) => [c.id, Boolean(c.fav)]))
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pickerIdx, setPickerIdx] = useState(0);
  const [triageIdx, setTriageIdx] = useState(0);
  const [triageMood, setTriageMood] = useState(TRIAGE_QUEUE[0].suggested);
  const [klipyStarred, setKlipyStarred] = useState<Record<string, boolean>>({ "k-1": true, "k-8": true });
  const [toast, setToast] = useState<string | null>(null);

  const flashToast = (msg: string, id?: string) => {
    setToast(msg);
    if (id) setCopiedId(id);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
      if (id) setCopiedId((prev) => (prev === id ? null : prev));
    }, 1100);
  };

  const filteredClips = SAMPLE_CLIPS.filter((c) => {
    if (universe !== "all" && c.universe !== universe) return false;
    if (moodFilter !== "all" && c.vibeId !== moodFilter) return false;
    return true;
  });

  const pinnedMoods = ["laugh", "fun", "hype", "rage", "tired", "serious"];
  const activeTriage = TRIAGE_QUEUE[triageIdx % TRIAGE_QUEUE.length];

  const tabs: { id: MockupTab; label: string; Icon: typeof SquaresFour }[] = [
    { id: "library", label: "Library", Icon: SquaresFour },
    { id: "picker", label: "Quick Picker", Icon: Lightning },
    { id: "triage", label: "Triage", Icon: Queue },
    { id: "discover", label: "Discover", Icon: Globe },
  ];

  return (
    <div className="space-y-5">
      {/* Interactive Mode Switcher */}
      <div className="mx-auto w-full max-w-sm sm:w-fit">
        <div className="grid w-full grid-cols-2 gap-0.5 rounded-3xl p-1 liquid-bar sm:inline-flex sm:w-auto sm:grid-cols-none sm:gap-1 sm:rounded-full">
          {tabs.map((t) => {
            const active = tab === t.id;
            const TabIcon = t.Icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setPopoverOpen(false);
                }}
                className={`relative flex min-w-0 w-full items-center justify-center gap-1 rounded-full px-1 py-2 text-[10px] font-medium transition-colors sm:w-auto sm:gap-1.5 sm:px-4 sm:py-1.5 sm:text-xs ${
                  active ? "text-white" : "text-white/60 hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mockup-switcher"
                    transition={{ type: "spring", stiffness: 460, damping: 32 }}
                    className="absolute inset-0 rounded-full liquid-pill-active"
                  />
                )}
                <span className="relative z-10 inline-flex min-w-0 items-center gap-1 whitespace-nowrap sm:gap-1.5">
                  <TabIcon size={13} weight="duotone" className="shrink-0 sm:hidden" />
                  <TabIcon size={14} weight="duotone" className="hidden shrink-0 sm:block" />
                  <span>{t.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* App Mockup Stage */}
      <AnimatePresence mode="wait">
        {tab === "library" && (
          <motion.div
            key="library"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="liquid-shell relative w-full min-w-0 overflow-hidden rounded-[24px] text-left"
          >
            {/* Titlebar */}
            <div className="flex h-12 items-center justify-between gap-3 border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5 shrink-0">
                <img
                  src={mimoraLogo}
                  alt="Mimora"
                  className="h-7 w-7 rounded-[22%] ring-1 ring-white/20 object-cover"
                />
                <span className="text-sm font-semibold tracking-tight text-white">Mimora</span>
                <span className="hidden sm:inline-block rounded-full liquid-bar px-2 py-0.5 text-[10px] font-medium text-violet-200/85">
                  1,772 items
                </span>
              </div>

              <div className="relative hidden md:block w-full max-w-sm">
                <MagnifyingGlass
                  size={13}
                  weight="bold"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-violet-300"
                />
                <div className="w-full rounded-full liquid-pill py-1 pl-8 pr-4 text-[11px] text-white/40">
                  Search or paste a GIF link (press /)
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTab("picker")}
                  className="hidden sm:flex items-center gap-1 rounded-full liquid-pill px-2.5 py-1 text-[11px] font-medium text-white/90"
                >
                  <Lightning size={12} weight="duotone" className="text-violet-300" />
                  Quick Picker
                </button>
                <span className="hidden lg:flex items-center gap-1 rounded-full liquid-pill px-2.5 py-1 text-[11px] font-medium text-white/85">
                  <LinkSimple size={12} weight="duotone" className="text-violet-300" />
                  Import URL
                </span>
                <span className="hidden sm:flex items-center gap-1 rounded-full liquid-pill-active px-2.5 py-1 text-[11px] font-semibold text-white">
                  <FolderPlus size={12} weight="duotone" />
                  Import Folder
                </span>
                <div className="ml-1 hidden sm:flex items-center gap-1 text-white/50">
                  <Minus size={12} weight="bold" />
                  <X size={12} weight="bold" />
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="flex min-h-[430px] min-w-0">
              {/* Left Sidebar */}
              <aside className="hidden md:flex w-44 shrink-0 flex-col justify-between border-r border-white/10 p-2.5">
                <div className="space-y-0.5 text-[11px] font-medium">
                  {[
                    { id: "library", label: "Library", icon: SquaresFour, active: true },
                    { id: "local", label: "Local", icon: HardDrives },
                    { id: "triage", label: "Triage", icon: Queue, badge: "677", onClick: () => setTab("triage") },
                    { id: "favorites", label: "Favourites", icon: Heart },
                    { id: "recent", label: "Recent", icon: Clock },
                    { id: "collections", label: "Collections", icon: Stack },
                    { id: "discover", label: "Discover", icon: Globe, onClick: () => setTab("discover") },
                    { id: "settings", label: "Settings", icon: GearSix },
                  ].map((nav) => {
                    const Icon = nav.icon;
                    return (
                      <button
                        key={nav.id}
                        type="button"
                        onClick={nav.onClick}
                        className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 transition-colors ${
                          nav.active
                            ? "liquid-pill-active text-white"
                            : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Icon size={14} weight="duotone" />
                          {nav.label}
                        </span>
                        {nav.badge && (
                          <span className="rounded-full bg-white/12 px-1.5 py-0.5 text-[9px] font-semibold text-violet-200">
                            {nav.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="liquid-surface rounded-xl p-2.5 text-[10px] text-white/65 space-y-1.5">
                  <div className="flex items-center gap-1 font-semibold text-violet-200">
                    <Keyboard size={12} weight="duotone" />
                    Quick Picker
                  </div>
                  <div className="flex items-center gap-1">
                    {["Ctrl", "Shift", "G"].map((k, idx) => (
                      <span key={k} className="flex items-center gap-1">
                        <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-white/90 border border-white/12">
                          {k}
                        </kbd>
                        {idx < 2 && <span className="text-white/35">+</span>}
                      </span>
                    ))}
                  </div>
                </div>
              </aside>

              {/* Main Canvas */}
              <div className="relative flex min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-x-auto rounded-full p-1 liquid-bar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-initial">
                    {[
                      { id: "all" as const, label: "All", count: "1,772", Icon: SquaresFour },
                      { id: "anime_cartoon" as const, label: "Anime & Cartoons", count: "921", Icon: FilmStrip },
                      { id: "live_meme" as const, label: "Live & Memes", count: "851", Icon: VideoCamera },
                    ].map((u) => {
                      const active = universe === u.id;
                      const UIcon = u.Icon;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setUniverse(u.id)}
                          className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                            active
                              ? "liquid-pill-active text-white"
                              : "text-white/60 hover:text-white"
                          }`}
                        >
                          <UIcon size={12} weight="duotone" />
                          {u.label}
                          <span className="text-[9px] opacity-65">{u.count}</span>
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[11px] text-white/45">{filteredClips.length} shown</span>
                </div>

                {/* Mood Bar + Interactive Popover */}
                <div className={`relative flex max-w-full items-center gap-1 ${
                  popoverOpen
                    ? "flex-wrap overflow-visible"
                    : "flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible"
                }`}>
                  <button
                    type="button"
                    onClick={() => setPopoverOpen((v) => !v)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                      moodFilter !== "all" || popoverOpen
                        ? "liquid-pill-active text-white"
                        : "liquid-pill text-white/80"
                    }`}
                  >
                    <SquaresFour size={11} weight="duotone" />
                    <span>
                      {moodFilter === "all"
                        ? "All Moods"
                        : MOOD_LIST.find((m) => m.id === moodFilter)?.label}
                    </span>
                    <CaretDown size={10} weight="bold" />
                  </button>

                  {pinnedMoods.map((mid) => {
                    const m = MOOD_LIST.find((x) => x.id === mid)!;
                    const MIcon = m.Icon;
                    const selected = moodFilter === mid;
                    return (
                      <button
                        key={mid}
                        type="button"
                        onClick={() => {
                          setMoodFilter(selected ? "all" : mid);
                          setPopoverOpen(false);
                        }}
                        className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium ${
                          selected
                            ? "liquid-pill-active text-white"
                            : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                        }`}
                      >
                        <MIcon size={11} weight="duotone" className={selected ? "text-white" : m.color} />
                        {m.label}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setMoodFilter(moodFilter === "relax" ? "all" : "relax");
                      setPopoverOpen(false);
                    }}
                    className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium ${
                      moodFilter === "relax"
                        ? "liquid-pill-active text-white"
                        : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <Coffee size={11} weight="duotone" className={moodFilter === "relax" ? "text-white" : "text-lime-300"} />
                    Relax
                  </button>

                  {popoverOpen && (
                    <div className="liquid-popover absolute top-9 left-0 z-30 w-[360px] max-w-full rounded-2xl p-2">
                      <div className="mb-1.5 flex items-center justify-between px-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                        <span>Choose Mood</span>
                        {moodFilter !== "all" && (
                          <button
                            type="button"
                            onClick={() => {
                              setMoodFilter("all");
                              setPopoverOpen(false);
                            }}
                            className="text-violet-300 hover:text-white"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {MOOD_LIST.map((m) => {
                          const MIcon = m.Icon;
                          const active = moodFilter === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                setMoodFilter(m.id);
                                setPopoverOpen(false);
                              }}
                              className={`flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-[11px] font-medium ${
                                active
                                  ? "liquid-pill-active text-white"
                                  : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                              }`}
                            >
                              <MIcon size={11} weight="duotone" className={active ? "text-white" : m.color} />
                              <span className="truncate">{m.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Tiles Grid */}
                <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {filteredClips.map((clip) => (
                    <MockTileArt
                      key={clip.id}
                      clip={clip}
                      starred={Boolean(favMap[clip.id])}
                      copied={copiedId === clip.id}
                      onToggleStar={() =>
                        setFavMap((prev) => ({ ...prev, [clip.id]: !prev[clip.id] }))
                      }
                      onCopy={() => flashToast(`Copied native GIF link for "${clip.title}"`, clip.id)}
                    />
                  ))}
                </div>
              </div>
            </div>

            {toast && (
              <div className="pointer-events-none absolute bottom-4 right-4 z-40 rounded-full liquid-pill-active px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-xl">
                {toast}
              </div>
            )}
          </motion.div>
        )}

        {tab === "picker" && (
          <motion.div
            key="picker"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto w-full min-w-0 max-w-[700px] liquid-shell overflow-hidden rounded-[24px] text-left"
          >
            <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
              <img src={mimoraLogo} alt="Mimora" className="h-6 w-6 rounded-[22%] object-cover" />
              <div className="flex flex-1 items-center gap-2 rounded-full liquid-bar px-3 py-1.5 text-xs text-white/50">
                <MagnifyingGlass size={13} weight="bold" className="text-violet-300" />
                <span>Search reactions or paste URL...</span>
              </div>
              <span className="hidden shrink-0 rounded-full bg-white/8 px-2.5 py-1 text-[10px] font-medium text-violet-200 sm:inline-flex">
                Smart: Discord Ready
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2">
              <div className="flex flex-wrap items-center gap-1">
                {["Library", "Local", "Favs", "Recent", "Discover"].map((sc, i) => (
                  <span
                    key={sc}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      i === 0 ? "liquid-pill-active text-white" : "text-white/55"
                    }`}
                  >
                    {sc}
                  </span>
                ))}
              </div>
              <img src={poweredByKlipy} alt="Powered by KLIPY" className="h-3 w-auto opacity-85" />
            </div>

            <div className="grid min-w-0 grid-cols-2 gap-2 p-3 sm:gap-2.5 sm:p-4 sm:grid-cols-4">
              {SAMPLE_CLIPS.slice(0, 8).map((clip, i) => (
                <div
                  key={clip.id}
                  onClick={() => {
                    setPickerIdx(i);
                    flashToast(`Pasted "${clip.title}"`, clip.id);
                  }}
                  className={`relative aspect-square overflow-hidden rounded-2xl liquid-card cursor-pointer transition-all ${
                    pickerIdx === i
                      ? "ring-2 ring-violet-400/95 shadow-[0_0_20px_rgba(167,139,250,0.45)]"
                      : "hover:ring-1 hover:ring-white/25"
                  }`}
                >
                  <div className={`absolute inset-0 bg-gradient-to-br ${clip.gradient}`} />
                  <div className="relative z-10 flex h-full flex-col justify-between p-2.5">
                    <span className="self-start rounded-full bg-black/55 px-2 py-0.5 text-[9px] font-medium text-white/85">
                      {clip.vibeLabel}
                    </span>
                    <span className="truncate text-[11px] font-medium text-white/95">
                      {clip.title}
                    </span>
                  </div>
                  {copiedId === clip.id && (
                    <div className="absolute inset-0 flex items-center justify-center bg-violet-600/45 backdrop-blur-[2px]">
                      <span className="rounded-full bg-black/85 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                        Auto-Pasted
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-2 text-[10px] text-white/50">
              <span>Arrows Navigate · Enter Paste · Drag Anywhere</span>
              <span>Tab Scope · Esc Hide</span>
            </div>
          </motion.div>
        )}

        {tab === "triage" && (
          <motion.div
            key="triage"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="w-full min-w-0 liquid-shell overflow-hidden rounded-[24px] p-3 text-left sm:p-5"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-white">Triage Queue</span>
                <span className="rounded-full liquid-bar px-2.5 py-0.5 text-[11px] text-white/75">
                  {677 - triageIdx} remaining
                </span>
                {triageIdx > 0 && (
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-400/25 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
                    {triageIdx} sorted
                  </span>
                )}
              </div>
              <span className="text-[11px] text-white/45">
                1-9 select mood · Enter confirm · Arrows skip
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
              {/* Preview Panel */}
              <div className="lg:col-span-3 liquid-surface flex flex-col justify-between rounded-2xl p-4 min-h-[300px]">
                <div className={`flex-1 rounded-xl bg-gradient-to-br ${activeTriage.gradient} p-5 flex items-center justify-center border border-white/10`}>
                  <div className="text-center space-y-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-violet-200 border border-white/15">
                      {activeTriage.title}
                    </span>
                    <p className="text-[11px] text-white/55 font-mono">{activeTriage.file}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setTriageIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 rounded-full liquid-pill px-3 py-1 text-xs font-medium text-white/80"
                  >
                    <ArrowLeft size={12} weight="bold" />
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => setTriageIdx((i) => i + 1)}
                    className="inline-flex items-center gap-1 rounded-full liquid-pill px-3 py-1 text-xs font-medium text-white/80"
                  >
                    Skip
                    <ArrowRight size={12} weight="bold" />
                  </button>
                </div>
              </div>

              {/* Right Controls */}
              <div className="lg:col-span-2 liquid-surface flex flex-col justify-between rounded-2xl p-4 space-y-3">
                <div className="space-y-3">
                  <div>
                    <span className="mb-1 block text-[10px] font-medium text-white/55">
                      Choose Mood
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {MOOD_LIST.map((m, idx) => {
                        const MIcon = m.Icon;
                        const selected = triageMood === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setTriageMood(m.id)}
                            className={`flex items-center justify-between gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium ${
                              selected
                                ? "liquid-pill-active text-white"
                                : "liquid-pill text-white/75"
                            }`}
                          >
                            <span className="flex items-center gap-1 truncate">
                              <MIcon size={11} weight="duotone" className={selected ? "text-white" : m.color} />
                              <span className="truncate">{m.label}</span>
                            </span>
                            {idx < 9 && (
                              <span className="text-[9px] font-mono opacity-55">{idx + 1}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const nextIdx = triageIdx + 1;
                    setTriageIdx(nextIdx);
                    setTriageMood(TRIAGE_QUEUE[nextIdx % TRIAGE_QUEUE.length].suggested);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full liquid-pill-active py-2.5 text-xs font-semibold text-white"
                >
                  <Check size={14} weight="bold" />
                  Confirm &amp; Next (Enter)
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {tab === "discover" && (
          <motion.div
            key="discover"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="w-full min-w-0 liquid-shell overflow-hidden rounded-[24px] p-3 text-left space-y-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <MagnifyingGlass
                  size={14}
                  weight="bold"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-violet-300"
                />
                <div className="w-full rounded-full liquid-pill py-1.5 pl-9 pr-4 text-xs text-white/55">
                  Search KLIPY...
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] text-white/45">Click to copy · Heart to save</span>
                <span className="inline-flex items-center rounded-full liquid-bar px-3 py-1">
                  <a href="https://klipy.com" target="_blank" rel="noopener noreferrer" aria-label="Powered by KLIPY, visit KLIPY" className="inline-flex items-center">
                    <img src={poweredByKlipy} alt="Powered by KLIPY" className="h-3.5 w-auto" />
                  </a>
                </span>
              </div>
            </div>

                <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {KLIPY_CLIPS.map((clip) => {
                const isStarred = Boolean(klipyStarred[clip.id]);
                const isCopied = copiedId === clip.id;
                return (
                  <div
                    key={clip.id}
                    onClick={() => flashToast(`Copied KLIPY GIF URL for "${clip.title}"`, clip.id)}
                    className="group relative min-w-0 aspect-[4/3] overflow-hidden rounded-2xl liquid-card cursor-pointer transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <div className={`absolute inset-0 bg-gradient-to-br ${clip.gradient}`} />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setKlipyStarred((prev) => ({ ...prev, [clip.id]: !prev[clip.id] }));
                      }}
                      aria-label={`${isStarred ? "Remove favourite" : "Add to favourites"} ${clip.title}`}
                      className={`absolute top-2 right-2 z-10 rounded-full p-1.5 border backdrop-blur-md transition-all ${
                        isStarred
                          ? "bg-rose-500 border-rose-300/60 text-white opacity-100 shadow-[0_0_12px_rgba(244,63,94,0.5)]"
                          : "bg-black/65 border-white/15 text-white/80 hover:text-rose-300 opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      <Heart size={12} weight={isStarred ? "fill" : "bold"} />
                    </button>

                    <div className="relative z-10 flex h-full flex-col justify-between p-2.5">
                      <span className="self-start rounded-full bg-black/50 px-2 py-0.5 text-[9px] font-medium text-white/75">
                        {clip.tag}
                      </span>
                      <div className="flex items-center justify-between gap-1.5">
                        <p className="truncate text-[11px] font-medium text-white/95">
                          {clip.title}
                        </p>
                        <Copy size={11} weight="bold" className="text-white/55 shrink-0" />
                      </div>
                    </div>

                    {isCopied && (
                      <div className="absolute inset-0 z-20 flex items-center justify-center bg-violet-600/40 backdrop-blur-[2px]">
                        <span className="rounded-full bg-black/85 px-2.5 py-0.5 text-[10px] font-semibold text-white border border-white/20">
                          Ready
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
