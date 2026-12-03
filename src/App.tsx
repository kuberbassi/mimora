import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  ArrowCounterClockwise,
  Clock,
  CloudArrowDown,
  CloudArrowUp,
  Cpu,
  Eye,
  EyeSlash,
  FilmStrip,
  FolderPlus,
  GearSix,
  Globe,
  HardDrives,
  Heart,
  Keyboard,
  Lightning,
  LinkSimple,
  MagnifyingGlass,
  Minus,
  PencilSimple,
  Plus,
  Queue,
  ShieldCheck,
  SquaresFour,
  Stack,
  Trash,
  VideoCamera,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import {
  addToCollection,
  clearRecentHistory,
  copyAndUseGif,
  createCollection,
  deleteCollection,
  deleteGif,
  exportBackup,
  factoryReset,
  getBackupInfo,
  getCategoryCounts,
  getFfmpegStatus,
  getSettings,
  importFolder,
  importFromUrl,
  installFfmpeg,
  listCollections,
  removeFromCollection,
  renameCollection,
  restoreBackup,
  saveSettings,
  searchGifs,
  showPicker,
  testKlipyKey,
  toggleFavorite,
  updateGifMetadata,
} from "./api";
import mimoraLogo from "./assets/mimora-squircle.png";
import { DiscoverView } from "./components/DiscoverView";
import { LiquidSelect } from "./components/LiquidSelect";
import { LiquidToggle } from "./components/LiquidToggle";
import { MediaTile } from "./components/MediaTile";
import { formatShortcutTokens, ShortcutRecorder } from "./components/ShortcutRecorder";
import { TriageView } from "./components/TriageView";
import { VibeIcon } from "./components/VibeIcon";
import { VirtualMediaGrid } from "./components/VirtualMediaGrid";
import type {
  AppSettings,
  BackupInfo,
  CategoryCounts,
  Collection,
  FfmpegProgress,
  FfmpegStatus,
  GifItem,
  PasteMode,
  UniverseId,
  VibeId,
} from "./types";
import { VIBES } from "./types";

type NavSection =
  | "all"
  | "local"
  | "triage"
  | "favorites"
  | "recent"
  | "collections"
  | "discover"
  | "settings";

const PASTE_MODE_OPTIONS = [
  {
    value: "smart" as PasteMode,
    label: "Smart (Auto)",
    description: "GIF link in Discord, MP4 loop in WhatsApp, GIF file elsewhere",
  },
  {
    value: "link" as PasteMode,
    label: "Native GIF Link",
    description: "Direct URL embed where supported",
  },
  {
    value: "mp4" as PasteMode,
    label: "MP4 Loop",
    description: "Best for WhatsApp and Telegram",
  },
  {
    value: "file" as PasteMode,
    label: "GIF File",
    description: "Copies local .gif file to clipboard",
  },
];

export function App() {
  const [section, setSection] = useState<NavSection>("all");
  const [selectedUniverse, setSelectedUniverse] = useState<UniverseId>("all");
  const [selectedVibe, setSelectedVibe] = useState<VibeId>("all");
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [searchSuggestion, setSearchSuggestion] = useState<string | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [counts, setCounts] = useState<CategoryCounts>({
    total: 0,
    animeCartoon: 0,
    liveMeme: 0,
    vibes: [],
  });
  const [collections, setCollections] = useState<Collection[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    shortcut: "CommandOrControl+Shift+G",
    autoPaste: true,
    closeToTray: true,
    pasteMode: "smart",
    klipyApiKey: "",
    alwaysAnimateGrid: true,
  });
  const [backupInfo, setBackupInfo] = useState<BackupInfo | null>(null);
  const [ffmpegStatus, setFfmpegStatus] = useState<FfmpegStatus>({
    installed: false,
    path: null,
    source: null,
  });
  const [installingFfmpeg, setInstallingFfmpeg] = useState(false);
  const [ffmpegProgress, setFfmpegProgress] = useState<FfmpegProgress | null>(null);
  const [confirmedGeneralIds, setConfirmedGeneralIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem("mimora.triagedGeneralIds");
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [urlFavorite, setUrlFavorite] = useState(true);
  const [importingUrl, setImportingUrl] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [editingItem, setEditingItem] = useState<GifItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editUniverse, setEditUniverse] = useState("live_meme");
  const [editVibe, setEditVibe] = useState("general");
  const [editTags, setEditTags] = useState("");
  const [editCollectionId, setEditCollectionId] = useState("");
  const [newCollectionName, setNewCollectionName] = useState("");
  const [renamingCollectionId, setRenamingCollectionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const newColInputRef = useRef<HTMLInputElement | null>(null);
  const refreshSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const appWin = getCurrentWindow();

  const hasCategoryFilters = section === "all" || section === "local";

  const showToast = (msg: string) => {
    setStatusBanner(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusBanner(null);
      toastTimerRef.current = null;
    }, 3000);
  };

  const refreshBackupInfo = () => {
    getBackupInfo().then(setBackupInfo).catch(() => {});
  };

  const refreshLibrary = async (resetScroll = true) => {
    const seq = ++refreshSeqRef.current;
    try {
      const cols = await listCollections();
      if (seq !== refreshSeqRef.current) return;
      setCollections(cols);

      if (section === "collections" && !selectedCollectionId) {
        if (cols.length > 0) {
          setSelectedCollectionId(cols[0].id);
        } else {
          setGifs([]);
          setSearchSuggestion(null);
        }
        return;
      }

      const sourceFilter = section === "local" ? "local" : undefined;
      const universeFilter =
        hasCategoryFilters && selectedUniverse !== "all" ? selectedUniverse : undefined;

      const [res, catCounts] = await Promise.all([
        searchGifs({
          query: section === "triage" ? undefined : query,
          universe: universeFilter,
          vibe:
            section === "triage"
              ? "general"
              : hasCategoryFilters && selectedVibe !== "all"
                ? selectedVibe
                : undefined,
          sourceType: sourceFilter,
          favoritesOnly: section === "favorites",
          recentOnly: section === "recent",
          collectionId:
            section === "collections" && selectedCollectionId
              ? selectedCollectionId
              : undefined,
        }),
        getCategoryCounts(universeFilter, sourceFilter),
      ]);
      if (seq !== refreshSeqRef.current) return;
      setGifs(res.items);
      setSearchSuggestion(res.suggestion);
      setCounts(catCounts);
      if (resetScroll && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    getSettings()
      .then((s) => {
        setSettings(s);
        setSettingsLoaded(true);
      })
      .catch(() => setSettingsLoaded(true));
    getFfmpegStatus().then(setFfmpegStatus).catch(() => {});
    refreshBackupInfo();

    const unlistenSettings = listen<AppSettings>("settings-changed", (ev) => {
      if (ev.payload) {
        setSettings(ev.payload);
        setSettingsLoaded(true);
      }
    });
    const unlistenProgress = listen<FfmpegProgress>("ffmpeg-progress", (ev) => {
      if (ev.payload) {
        setFfmpegProgress(ev.payload);
      }
    });
    return () => {
      unlistenSettings.then((fn) => fn());
      unlistenProgress.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    refreshLibrary(true);
    if (section === "settings") {
      refreshBackupInfo();
      getFfmpegStatus().then(setFfmpegStatus).catch(() => {});
    }
  }, [section, selectedUniverse, selectedVibe, selectedCollectionId, query]);

  useEffect(() => {
    const unlisten = listen("media-batch-ready", () => {
      refreshLibrary(false);
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [section, selectedUniverse, selectedVibe, selectedCollectionId, query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleImportFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      const res = await importFolder(selected, false);
      showToast(
        `Imported ${res.imported} items (${res.duplicates} duplicates skipped)`
      );
      refreshLibrary(true);
      refreshBackupInfo();
    }
  };

  const handleToggleFavorite = async (item: GifItem) => {
    await toggleFavorite(item.id);
    refreshLibrary(false);
  };

  const openEditor = (item: GifItem) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditUniverse(item.universe || "live_meme");
    setEditVibe(item.primaryVibe || "general");
    setEditTags(item.tags.join(", "));
    setEditCollectionId(selectedCollectionId ?? "");
  };

  const handleSaveEdit = async () => {
    if (!editingItem) return;
    const tags = editTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    await updateGifMetadata(editingItem.id, editTitle, editUniverse, editVibe, tags);
    if (editCollectionId) {
      await addToCollection(editCollectionId, editingItem.id);
    }
    setEditingItem(null);
    showToast("Saved changes");
    refreshLibrary(false);
  };

  const handleDelete = async () => {
    if (!editingItem) return;
    await deleteGif(editingItem.id);
    setEditingItem(null);
    refreshLibrary(false);
  };

  const handleCreateCollection = async () => {
    const trimmed = newCollectionName.trim();
    if (!trimmed) {
      newColInputRef.current?.focus();
      showToast("Type a collection name first");
      return;
    }
    try {
      const created = await createCollection(trimmed);
      setNewCollectionName("");
      setSelectedCollectionId(created.id);
      showToast(`Created pack "${created.name}"`);
      await refreshLibrary(true);
    } catch (err) {
      showToast(`Could not create collection: ${String(err)}`);
    }
  };

  const handleRenameCollection = async (col: Collection) => {
    if (!renameValue.trim()) {
      setRenamingCollectionId(null);
      return;
    }
    await renameCollection(col.id, renameValue.trim());
    setRenamingCollectionId(null);
    refreshLibrary(false);
  };

  const handleDeleteCollection = async (col: Collection) => {
    await deleteCollection(col.id);
    if (selectedCollectionId === col.id) {
      setSelectedCollectionId(null);
    }
    showToast(`Deleted "${col.name}"`);
    refreshLibrary(true);
  };

  const handleSaveSettings = async (override?: AppSettings, silent = false) => {
    const prev = settings;
    const next = override ?? settings;
    setSettings(next);
    try {
      await saveSettings(next);
      refreshBackupInfo();
      if (!silent) showToast("Settings saved");
    } catch (err) {
      setSettings(prev);
      showToast(String(err));
    }
  };

  const handleTestKlipyKey = async () => {
    if (!settings.klipyApiKey.trim()) {
      showToast("Enter your KLIPY API key first");
      return;
    }
    setTestingKey(true);
    try {
      const ok = await testKlipyKey(settings.klipyApiKey);
      showToast(ok ? "KLIPY key verified and working" : "Key responded with no results");
    } catch (e) {
      showToast(`KLIPY check failed: ${String(e)}`);
    } finally {
      setTestingKey(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const dest = await save({
        defaultPath: `mimora-backup-${dateStr}.zip`,
        filters: [{ name: "Mimora Backup", extensions: ["zip"] }],
      });
      if (!dest) return;
      showToast("Creating portable backup...");
      const count = await exportBackup(dest);
      refreshBackupInfo();
      showToast(`Exported full backup (${count} media files + settings)`);
    } catch (e) {
      showToast(`Export failed: ${String(e)}`);
    }
  };

  const handleRestoreBackup = async () => {
    try {
      const src = await open({
        multiple: false,
        filters: [{ name: "Mimora Backup", extensions: ["zip", "json"] }],
      });
      if (typeof src !== "string") return;
      const summary = await restoreBackup(src);
      const updatedSettings = await getSettings();
      setSettings(updatedSettings);
      refreshBackupInfo();
      await refreshLibrary(true);
      showToast(
        `Restored ${summary.gifsRestored} GIFs, ${summary.collectionsRestored} packs${
          summary.apiKeyRestored ? ", and KLIPY API key" : ""
        }`
      );
    } catch (e) {
      showToast(`Restore failed: ${String(e)}`);
    }
  };

  const handleFactoryReset = async () => {
    try {
      await factoryReset();
      const fresh = await getSettings();
      setSettings(fresh);
      setSelectedCollectionId(null);
      setConfirmedGeneralIds(new Set());
      try {
        localStorage.removeItem("mimora.triagedGeneralIds");
      } catch {
        // Ignore storage errors
      }
      setConfirmResetOpen(false);
      refreshBackupInfo();
      await refreshLibrary(true);
      showToast("Factory reset complete. You can restore a backup anytime.");
    } catch (e) {
      showToast(`Reset failed: ${String(e)}`);
    }
  };

  const handleInstallFfmpeg = async () => {
    setInstallingFfmpeg(true);
    setFfmpegProgress({ stage: "downloading", downloadedBytes: 0, totalBytes: 0, percent: 0 });
    try {
      const st = await installFfmpeg();
      setFfmpegStatus(st);
      showToast("FFmpeg installed for offline conversion");
    } catch (e) {
      showToast(`FFmpeg install failed: ${String(e)}`);
    } finally {
      setInstallingFfmpeg(false);
      setFfmpegProgress(null);
    }
  };

  const handleClearRecentHistory = async () => {
    await clearRecentHistory();
    showToast("Cleared recent history");
    refreshLibrary(true);
  };

  const handleImportUrl = async (rawUrl?: string) => {
    const targetUrl = (rawUrl ?? urlInput).trim();
    if (!targetUrl) return;
    setImportingUrl(true);
    try {
      const item = await importFromUrl(targetUrl, urlFavorite);
      setUrlInput("");
      setUrlModalOpen(false);
      if (rawUrl) setQuery("");
      showToast(`Imported "${item.title}"`);
      refreshBackupInfo();
      await refreshLibrary(true);
    } catch (e) {
      showToast(`Import failed: ${String(e)}`);
    } finally {
      setImportingUrl(false);
    }
  };

  const countForVibe = (id: string) =>
    counts.vibes.find((v) => v.vibe === id)?.count ?? 0;

  const generalCount = countForVibe("general");

  const handleConfirmGeneral = (gifId: string) => {
    setConfirmedGeneralIds((prev) => {
      const next = new Set(prev);
      next.add(gifId);
      try {
        localStorage.setItem("mimora.triagedGeneralIds", JSON.stringify([...next]));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  };

  const triageItems = gifs.filter((g) => !confirmedGeneralIds.has(g.id));

  const triageBadgeCount =
    section === "triage"
      ? triageItems.length
      : Math.max(0, generalCount - confirmedGeneralIds.size);

  const navItems: { id: NavSection; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "all", label: "Library", icon: <SquaresFour size={16} weight="duotone" /> },
    { id: "local", label: "Local", icon: <HardDrives size={16} weight="duotone" /> },
    {
      id: "triage",
      label: "Triage",
      icon: <Queue size={16} weight="duotone" />,
      badge: triageBadgeCount > 0 ? triageBadgeCount : undefined,
    },
    { id: "favorites", label: "Favourites", icon: <Heart size={16} weight="duotone" /> },
    { id: "recent", label: "Recently Used", icon: <Clock size={16} weight="duotone" /> },
    { id: "collections", label: "Collections", icon: <Stack size={16} weight="duotone" /> },
    { id: "discover", label: "Discover", icon: <Globe size={16} weight="duotone" /> },
    { id: "settings", label: "Settings", icon: <GearSix size={16} weight="duotone" /> },
  ];

  const universeTabs: { id: UniverseId; label: string; count: number; icon: React.ReactNode }[] = [
    {
      id: "all",
      label: "All",
      count: counts.total,
      icon: <SquaresFour size={14} weight="duotone" />,
    },
    {
      id: "anime_cartoon",
      label: "Anime & Cartoons",
      count: counts.animeCartoon,
      icon: <FilmStrip size={14} weight="duotone" />,
    },
    {
      id: "live_meme",
      label: "Live & Memes",
      count: counts.liveMeme,
      icon: <VideoCamera size={14} weight="duotone" />,
    },
  ];

  return (
    <div className="h-screen w-screen select-none overflow-hidden bg-transparent">
      <div className="liquid-shell flex h-full w-full flex-col overflow-hidden rounded-[26px]">
        {/* Ambient Liquid Glass glow layer */}
        <div className="pointer-events-none absolute -top-28 left-1/4 h-72 w-72 rounded-full bg-violet-600/25 blur-[90px]" />
        <div className="pointer-events-none absolute bottom-0 right-1/6 h-80 w-80 rounded-full bg-fuchsia-600/18 blur-[100px]" />
        <div className="pointer-events-none absolute top-1/2 -left-24 h-64 w-64 rounded-full bg-indigo-500/20 blur-[90px]" />

        {/* Titlebar */}
        <header
          data-tauri-drag-region
          className="relative z-10 flex h-14 shrink-0 items-center justify-between border-b border-white/10 px-4"
        >
          <div data-tauri-drag-region className="flex items-center gap-3">
            <img
              src={mimoraLogo}
              alt="Mimora"
              className="h-8 w-8 rounded-[22%] shadow-md shadow-violet-600/30 ring-1 ring-white/20 object-cover"
            />
            <span className="text-[15px] font-semibold tracking-tight text-white">
              Mimora
            </span>
            <span className="rounded-full liquid-bar px-2.5 py-0.5 text-[11px] font-medium text-violet-200/85">
              {counts.total} items
            </span>
          </div>

          {section !== "discover" && section !== "settings" && section !== "triage" && (
            <div className="relative w-full max-w-md mx-4">
              <MagnifyingGlass
                size={15}
                weight="bold"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-violet-300"
              />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search or paste a GIF link (press /)"
                className="w-full rounded-full liquid-pill py-1.5 pl-9 pr-8 text-xs text-white placeholder:text-white/40 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/45 hover:text-white"
                >
                  <X size={14} weight="bold" />
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => showPicker()}
              className="flex items-center gap-1.5 rounded-full liquid-pill px-3 py-1.5 text-xs font-medium text-violet-100 hover:bg-white/15 transition-colors"
            >
              <Lightning size={14} weight="duotone" className="text-violet-300" />
              Quick Picker
            </button>
            <button
              type="button"
              onClick={() => setUrlModalOpen(true)}
              className="flex items-center gap-1.5 rounded-full liquid-pill px-3 py-1.5 text-xs font-medium text-white/90 hover:bg-white/15 transition-colors"
            >
              <LinkSimple size={14} weight="duotone" className="text-violet-300" />
              Import URL
            </button>
            <button
              type="button"
              onClick={handleImportFolder}
              className="flex items-center gap-1.5 rounded-full liquid-pill-active px-3.5 py-1.5 text-xs font-semibold text-white transition-transform hover:scale-[1.02]"
            >
              <FolderPlus size={14} weight="duotone" />
              Import Folder
            </button>

            <div className="ml-2 flex items-center gap-1">
              <button
                type="button"
                onClick={() => appWin.minimize()}
                className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
              >
                <Minus size={14} weight="bold" />
              </button>
              <button
                type="button"
                onClick={() => appWin.close()}
                className="rounded-full p-1.5 text-white/60 hover:bg-rose-500/75 hover:text-white"
              >
                <X size={14} weight="bold" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="relative z-10 flex flex-1 overflow-hidden">
          <aside className="flex w-52 shrink-0 flex-col justify-between border-r border-white/10 p-3">
            <nav className="space-y-1">
              {navItems.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                      active ? "text-white" : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active"
                        transition={{ type: "spring", stiffness: 460, damping: 32 }}
                        className="absolute inset-0 rounded-xl liquid-pill-active"
                      />
                    )}
                    <span className="relative z-10 flex w-full items-center justify-between gap-2">
                      <span className="flex items-center gap-2.5">
                        {item.icon}
                        {item.label}
                      </span>
                      {item.badge !== undefined && (
                        <span className="rounded-full bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                          {item.badge}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="liquid-surface rounded-2xl p-3.5 text-[11px] text-white/65 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-violet-200">
                <Keyboard size={14} weight="duotone" />
                Quick Picker
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {formatShortcutTokens(settings.shortcut).map((k, idx, arr) => (
                  <span key={`${k}-${idx}`} className="flex items-center gap-1">
                    <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white/90 border border-white/12">
                      {k}
                    </kbd>
                    {idx < arr.length - 1 && (
                      <span className="text-[10px] text-white/35">+</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </aside>

          {/* Content Area */}
          <main className="flex flex-1 flex-col overflow-hidden p-4">
            {hasCategoryFilters && (
              <div className="mb-2.5 flex flex-col gap-1.5 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-full p-1 liquid-bar">
                    {universeTabs.map((u) => {
                      const active = selectedUniverse === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setSelectedUniverse(u.id)}
                          className={`relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                            active ? "text-white" : "text-white/60 hover:bg-white/[0.07] hover:text-white"
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="universe-pill"
                              transition={{ type: "spring", stiffness: 460, damping: 32 }}
                              className="absolute inset-0 rounded-full liquid-pill-active"
                            />
                          )}
                          <span className="relative z-10 flex items-center gap-1.5">
                            {u.icon}
                            {u.label}
                            <span className="text-[10px] opacity-65">{u.count}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="text-[11px] font-medium text-white/45">
                    {gifs.length} reactions
                  </span>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto px-1 py-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedVibe("all")}
                    className={`relative shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                      selectedVibe === "all"
                        ? "text-white"
                        : "text-white/60 hover:bg-white/[0.07] hover:text-white"
                    }`}
                  >
                    {selectedVibe === "all" && (
                      <motion.span
                        layoutId="main-vibe-pill"
                        transition={{ type: "spring", stiffness: 460, damping: 32 }}
                        className="absolute inset-0 rounded-full liquid-pill-active"
                      />
                    )}
                    <span className="relative z-10">All Vibes</span>
                  </button>
                  {VIBES.map((v) => {
                    const active = selectedVibe === v.id;
                    const cnt = countForVibe(v.id);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVibe(v.id)}
                        className={`relative shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                          active ? "text-white" : "text-white/60 hover:bg-white/[0.07] hover:text-white"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="main-vibe-pill"
                            transition={{ type: "spring", stiffness: 460, damping: 32 }}
                            className="absolute inset-0 rounded-full liquid-pill-active"
                          />
                        )}
                        <span className="relative z-10 flex items-center gap-1.5">
                          <VibeIcon vibe={v.id} size={13} weight="duotone" />
                          {v.label}
                          <span className="text-[10px] opacity-65">{cnt}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {section === "collections" && (
              <div className="mb-3.5 flex flex-wrap items-center gap-2 shrink-0">
                {collections.map((c) => {
                  const active = selectedCollectionId === c.id;
                  return (
                    <div key={c.id} className="flex items-center gap-1">
                      {renamingCollectionId === c.id ? (
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => handleRenameCollection(c)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenameCollection(c);
                            if (e.key === "Escape") setRenamingCollectionId(null);
                          }}
                          className="rounded-full liquid-pill px-3 py-1 text-xs text-white focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedCollectionId(c.id)}
                          className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? "liquid-pill-active text-white"
                              : "liquid-pill text-white/70 hover:text-white"
                          }`}
                        >
                          <span>
                            {c.name} ({c.itemCount})
                          </span>
                        </button>
                      )}
                      {active && renamingCollectionId !== c.id && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingCollectionId(c.id);
                              setRenameValue(c.name);
                            }}
                            className="rounded-full p-1 text-white/50 hover:bg-white/10 hover:text-white"
                          >
                            <PencilSimple size={12} weight="bold" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCollection(c)}
                            className="rounded-full p-1 text-rose-300/60 hover:bg-rose-500/20 hover:text-rose-200"
                          >
                            <Trash size={12} weight="bold" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
                <div className="flex items-center gap-1.5 ml-auto">
                  <input
                    ref={newColInputRef}
                    value={newCollectionName}
                    onChange={(e) => setNewCollectionName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreateCollection();
                    }}
                    placeholder="New collection pack..."
                    className="rounded-full liquid-pill px-3.5 py-1.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
                  />
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={handleCreateCollection}
                    className="flex items-center gap-1 rounded-full liquid-pill-active px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus size={14} weight="bold" />
                    Create
                  </motion.button>
                </div>
              </div>
            )}

            {query.trim().startsWith("http") && section !== "discover" && section !== "settings" && (
              <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl liquid-bar px-3.5 py-2 text-xs text-white/80 shrink-0">
                <span className="truncate">Detected GIF/Media link: {query.trim()}</span>
                <button
                  type="button"
                  disabled={importingUrl}
                  onClick={() => handleImportUrl(query)}
                  className="shrink-0 rounded-full liquid-pill-active px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {importingUrl ? "Importing..." : "Import URL"}
                </button>
              </div>
            )}

            {searchSuggestion && query.trim() && !query.trim().startsWith("http") && section !== "discover" && section !== "settings" && section !== "triage" && (
              <div className="mb-2.5 flex items-center gap-2 rounded-2xl liquid-bar px-3.5 py-2 text-xs text-white/70 shrink-0">
                <span>Did you mean</span>
                <button
                  type="button"
                  onClick={() => setQuery(searchSuggestion)}
                  className="rounded-full liquid-pill-active px-2.5 py-0.5 text-xs font-semibold text-white"
                >
                  {searchSuggestion}
                </button>
              </div>
            )}

            {section === "recent" && (
              <div className="mb-3 flex items-center justify-between shrink-0 px-1">
                <span className="text-xs font-medium text-white/55">
                  {gifs.length} recently used
                </span>
                {gifs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearRecentHistory}
                    className="flex items-center gap-1.5 rounded-full liquid-pill px-3 py-1 text-xs font-medium text-rose-200 hover:text-white"
                  >
                    <Trash size={13} weight="bold" />
                    Clear History
                  </button>
                )}
              </div>
            )}

            {section === "triage" ? (
              <TriageView
                items={triageItems}
                onUpdated={() => refreshLibrary(false)}
                onConfirmGeneral={handleConfirmGeneral}
                onToast={showToast}
              />
            ) : section === "discover" ? (
              <DiscoverView
                onStarred={(msg) => {
                  showToast(msg);
                  refreshLibrary(false);
                  refreshBackupInfo();
                }}
                onToast={showToast}
                onOpenSettings={() => setSection("settings")}
              />
            ) : section === "settings" ? (
              <div className="flex-1 overflow-y-auto p-1.5">
                <div className="max-w-2xl space-y-5 pb-6">
                  {/* Picker & Tray */}
                  <div className="liquid-surface rounded-2xl p-5 space-y-5">
                    <h2 className="text-sm font-semibold tracking-tight text-white">
                      Picker &amp; Tray
                    </h2>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                          Global Shortcut
                        </span>
                        <ShortcutRecorder
                          value={settings.shortcut}
                          onConfirm={(next) => {
                            const updated = { ...settings, shortcut: next };
                            handleSaveSettings(updated);
                          }}
                        />
                      </div>

                      <div>
                        <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                          Paste Format
                        </span>
                        <LiquidSelect
                          value={settings.pasteMode}
                          options={PASTE_MODE_OPTIONS}
                          onChange={(val) =>
                            handleSaveSettings({ ...settings, pasteMode: val }, true)
                          }
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                      <LiquidToggle
                        checked={settings.autoPaste}
                        onChange={(val) =>
                          handleSaveSettings({ ...settings, autoPaste: val }, true)
                        }
                        label="Auto-paste on select"
                        description="Restores previous window and pastes immediately"
                      />

                      <LiquidToggle
                        checked={settings.closeToTray}
                        onChange={(val) =>
                          handleSaveSettings({ ...settings, closeToTray: val }, true)
                        }
                        label="Close to system tray"
                        description="Keeps Quick Picker active in background"
                      />

                      <LiquidToggle
                        checked={settings.alwaysAnimateGrid}
                        onChange={(val) =>
                          handleSaveSettings({ ...settings, alwaysAnimateGrid: val }, true)
                        }
                        label="Animate grid previews"
                        description="Plays crisp GIFs smoothly like Discover (turn off for static posters)"
                      />
                    </div>
                  </div>

                  {/* KLIPY API */}
                  <div className="liquid-surface rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold tracking-tight text-white">
                        KLIPY API
                      </h2>
                      <span className="text-[11px] text-white/45">
                        Included in backups
                      </span>
                    </div>

                    <div>
                      <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                        API Key (klipy.com)
                      </span>
                      <div className="flex items-center gap-2.5">
                        <div className="relative flex-1">
                          <input
                            type={showApiKey ? "text" : "password"}
                            value={settings.klipyApiKey}
                            onChange={(e) =>
                              setSettings({ ...settings, klipyApiKey: e.target.value })
                            }
                            placeholder="Paste KLIPY key..."
                            className="h-10 w-full rounded-xl liquid-pill pl-3.5 pr-10 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiKey((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-white/50 hover:text-white"
                          >
                            {showApiKey ? <EyeSlash size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.96 }}
                          onClick={handleTestKlipyKey}
                          disabled={testingKey}
                          className="h-10 rounded-xl liquid-pill px-4 text-xs font-medium text-violet-200 hover:bg-white/10 disabled:opacity-50"
                        >
                          {testingKey ? "Checking..." : "Verify"}
                        </motion.button>
                      </div>
                    </div>

                    <div className="pt-1">
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => handleSaveSettings()}
                        className="rounded-full liquid-pill-active px-5 py-2 text-xs font-semibold text-white"
                      >
                        Save Settings
                      </motion.button>
                    </div>
                  </div>

                  {/* Backup & Reset */}
                  <div className="liquid-surface rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck size={17} weight="duotone" className="text-emerald-300" />
                        <h2 className="text-sm font-semibold tracking-tight text-white">
                          Backup &amp; Reset
                        </h2>
                      </div>
                      {backupInfo?.lastAutoBackup && (
                        <span className="text-[11px] text-white/45">
                          Last snapshot: {new Date(backupInfo.lastAutoBackup).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      )}
                    </div>

                    <p className="text-xs leading-relaxed text-white/55">
                      Local snapshots save automatically. Export a portable ZIP to restore your library, collections, and API key anytime.
                    </p>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={handleExportBackup}
                        className="flex items-center gap-1.5 rounded-full liquid-pill-active px-4 py-2 text-xs font-semibold text-white"
                      >
                        <CloudArrowDown size={15} weight="duotone" />
                        Export ZIP
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={handleRestoreBackup}
                        className="flex items-center gap-1.5 rounded-full liquid-pill px-4 py-2 text-xs font-semibold text-white/90 hover:bg-white/10"
                      >
                        <CloudArrowUp size={15} weight="duotone" />
                        Restore
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => setConfirmResetOpen(true)}
                        className="ml-auto flex items-center gap-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/25 px-4 py-2 text-xs font-semibold text-rose-200"
                      >
                        <ArrowCounterClockwise size={14} weight="bold" />
                        Factory Reset
                      </motion.button>
                    </div>
                  </div>

                  {/* Offline Media Engine (FFmpeg Sidecar) */}
                  <div className="liquid-surface rounded-2xl p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Cpu size={17} weight="duotone" className="text-violet-300" />
                        <h2 className="text-sm font-semibold tracking-tight text-white">
                          Offline Media Engine (FFmpeg)
                        </h2>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          ffmpegStatus.installed
                            ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/25"
                            : "bg-white/10 text-white/55 border border-white/10"
                        }`}
                      >
                        {ffmpegStatus.installed
                          ? `Ready (${ffmpegStatus.source})`
                          : "Not installed"}
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-white/55">
                      Converts local-only MP4/WebM clips to GIF (and back to MP4 for WhatsApp) offline. Stored inside Mimora&apos;s app data folder and removed automatically on Factory Reset.
                    </p>

                    {!ffmpegStatus.installed && (
                      <div className="space-y-2.5">
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.97 }}
                          disabled={installingFfmpeg}
                          onClick={handleInstallFfmpeg}
                          className="rounded-full liquid-pill-active px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          {installingFfmpeg
                            ? ffmpegProgress?.stage === "extracting"
                              ? "Extracting ffmpeg.exe..."
                              : `Downloading FFmpeg (${ffmpegProgress?.percent ?? 0}%)`
                            : "1-Click Install FFmpeg"}
                        </motion.button>

                        {installingFfmpeg && ffmpegProgress && (
                          <div className="space-y-1.5">
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400 transition-all duration-150"
                                style={{ width: `${Math.max(4, ffmpegProgress.percent)}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-white/50">
                              {ffmpegProgress.stage === "extracting"
                                ? "Extracting binary into app folder..."
                                : ffmpegProgress.totalBytes > 0
                                  ? `${(ffmpegProgress.downloadedBytes / 1048576).toFixed(1)} MB / ${(ffmpegProgress.totalBytes / 1048576).toFixed(1)} MB (${ffmpegProgress.percent}%)`
                                  : `${(ffmpegProgress.downloadedBytes / 1048576).toFixed(1)} MB downloaded...`}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : section === "collections" && collections.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-white/60">
                <Stack size={32} weight="duotone" className="mb-2 text-violet-300/70" />
                <p className="text-sm font-medium text-white/85">No custom collections yet</p>
                <p className="mt-1 max-w-sm text-xs text-white/45">
                  Type a pack name above and click Create, then add reactions from Library or Local via the edit icon.
                </p>
              </div>
            ) : gifs.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-white/55">
                <p className="text-sm font-medium">
                  {section === "collections"
                    ? "This collection pack is empty"
                    : "No reactions match this filter"}
                </p>
                <p className="mt-1 text-xs text-white/35">
                  {section === "collections"
                    ? "Click the edit icon on any GIF in Library or Local to add it to this pack"
                    : searchSuggestion
                      ? `Try searching for "${searchSuggestion}" instead`
                      : "Try another search term or switch categories above"}
                </p>
              </div>
            ) : !settingsLoaded ? (
              <div className="flex-1" />
            ) : (
              <VirtualMediaGrid
                items={gifs}
                variant="main"
                scrollContainerRef={scrollContainerRef}
                getKey={(item) => item.id}
                renderItem={(item) => (
                  <MediaTile
                    item={item}
                    alwaysAnimate={settings.alwaysAnimateGrid}
                    onUse={async (it) => {
                      const mode = await copyAndUseGif(it.id, false);
                      showToast(
                        mode === "link"
                          ? `Copied native GIF link for "${it.title}"`
                          : mode === "mp4"
                            ? `Copied MP4 loop for "${it.title}"`
                            : `Copied GIF file for "${it.title}"`
                      );
                    }}
                    onCopyLink={async (it) => {
                      await copyAndUseGif(it.id, false, "link");
                      showToast(`Copied native GIF link for "${it.title}"`);
                    }}
                    onToggleFavorite={handleToggleFavorite}
                    onEdit={openEditor}
                    onRemoveFromCollection={
                      section === "collections" && selectedCollectionId
                        ? async (it) => {
                            await removeFromCollection(selectedCollectionId, it.id);
                            showToast(`Removed "${it.title}" from pack`);
                            refreshLibrary(false);
                          }
                        : undefined
                    }
                  />
                )}
              />
            )}
          </main>
        </div>

        {/* Toast */}
        <AnimatePresence>
          {statusBanner && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              className="fixed bottom-5 right-5 z-50 rounded-full liquid-pill-active px-4 py-2 text-xs font-semibold text-white shadow-xl"
            >
              {statusBanner}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Edit Reaction Modal (with custom LiquidSelect dropdowns) */}
        <AnimatePresence>
          {editingItem && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
              onClick={() => setEditingItem(null)}
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 28 }}
                onClick={(e) => e.stopPropagation()}
                className="liquid-shell w-full max-w-md rounded-3xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Edit Reaction</h3>
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
                  >
                    <X size={16} weight="bold" />
                  </button>
                </div>

                <div>
                  <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                    Title
                  </span>
                  <input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="h-9 w-full rounded-xl liquid-pill px-3.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-violet-400/50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                      Category
                    </span>
                    <LiquidSelect
                      value={editUniverse}
                      options={[
                        { value: "anime_cartoon", label: "Anime & Cartoons" },
                        { value: "live_meme", label: "Live & Memes" },
                      ]}
                      onChange={setEditUniverse}
                    />
                  </div>

                  <div>
                    <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                      Vibe
                    </span>
                    <LiquidSelect
                      value={editVibe}
                      options={VIBES.map((v) => ({ value: v.id, label: v.label }))}
                      onChange={setEditVibe}
                    />
                  </div>
                </div>

                {collections.length > 0 && (
                  <div>
                    <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                      Collection Pack
                    </span>
                    <LiquidSelect
                      value={editCollectionId}
                      options={[
                        { value: "", label: "None" },
                        ...collections.map((c) => ({ value: c.id, label: c.name })),
                      ]}
                      onChange={setEditCollectionId}
                    />
                  </div>
                )}

                <div>
                  <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                    Tags (comma separated)
                  </span>
                  <input
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="h-9 w-full rounded-xl liquid-pill px-3.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-violet-400/50"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="flex items-center gap-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/40 px-3.5 py-1.5 text-xs font-medium text-rose-200"
                  >
                    <Trash size={14} weight="duotone" /> Remove
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingItem(null)}
                      className="rounded-full liquid-pill px-4 py-1.5 text-xs font-medium text-white/80"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="rounded-full liquid-pill-active px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Import URL Modal */}
        <AnimatePresence>
          {urlModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
              onClick={() => setUrlModalOpen(false)}
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 28 }}
                onClick={(e) => e.stopPropagation()}
                className="liquid-shell w-full max-w-md rounded-3xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Import GIF from URL</h3>
                  <button
                    type="button"
                    onClick={() => setUrlModalOpen(false)}
                    className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
                  >
                    <X size={16} weight="bold" />
                  </button>
                </div>

                <div>
                  <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                    Paste direct GIF, Google Images, Tenor, or KLIPY link
                  </span>
                  <input
                    autoFocus
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleImportUrl();
                    }}
                    placeholder="https://..."
                    className="h-10 w-full rounded-xl liquid-pill px-3.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
                  />
                </div>

                <LiquidToggle
                  checked={urlFavorite}
                  onChange={setUrlFavorite}
                  label="Star to Favourites"
                  description="Adds imported reaction straight to Favourites"
                />

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setUrlModalOpen(false)}
                    className="rounded-full liquid-pill px-4 py-1.5 text-xs font-medium text-white/80"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={importingUrl || !urlInput.trim()}
                    onClick={() => handleImportUrl()}
                    className="rounded-full liquid-pill-active px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {importingUrl ? "Importing..." : "Import"}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Factory Reset Confirmation Modal */}
        <AnimatePresence>
          {confirmResetOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
              onClick={() => setConfirmResetOpen(false)}
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 28 }}
                onClick={(e) => e.stopPropagation()}
                className="liquid-shell w-full max-w-sm rounded-3xl p-5 space-y-4"
              >
                <div className="flex items-center gap-2.5 text-rose-300">
                  <WarningCircle size={22} weight="duotone" />
                  <h3 className="text-sm font-semibold text-white">Confirm Factory Reset</h3>
                </div>
                <p className="text-xs leading-relaxed text-white/65">
                  This clears all Mimora database records, collections, tags, cached thumbnails, and your saved KLIPY API key. Export a ZIP backup first if you want to restore everything later.
                </p>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="rounded-full liquid-pill px-4 py-1.5 text-xs font-medium text-white/80"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleFactoryReset}
                    className="rounded-full bg-rose-500/85 hover:bg-rose-500 px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    Reset Everything
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
export default App;
