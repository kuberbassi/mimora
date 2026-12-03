import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Clock,
  FilmStrip,
  FolderPlus,
  GearSix,
  Globe,
  HardDrives,
  Heart,
  Keyboard,
  Lightning,
  MagnifyingGlass,
  Minus,
  PencilSimple,
  Plus,
  SquaresFour,
  Stack,
  Trash,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import {
  addToCollection,
  copyAndUseGif,
  createCollection,
  deleteCollection,
  deleteGif,
  getCategoryCounts,
  getSettings,
  importFolder,
  listCollections,
  renameCollection,
  saveSettings,
  searchGifs,
  showPicker,
  toggleFavorite,
  updateGifMetadata,
} from "./api";
import mimoraLogo from "./assets/mimora-squircle.png";
import { DiscoverView } from "./components/DiscoverView";
import { LiquidToggle } from "./components/LiquidToggle";
import { MediaTile } from "./components/MediaTile";
import { VibeIcon } from "./components/VibeIcon";
import type {
  AppSettings,
  CategoryCounts,
  Collection,
  GifItem,
  PasteMode,
  UniverseId,
  VibeId,
} from "./types";
import { VIBES } from "./types";

type NavSection =
  | "all"
  | "local"
  | "favorites"
  | "recent"
  | "collections"
  | "discover"
  | "settings";

const PAGE_SIZE = 40;

export function App() {
  const [section, setSection] = useState<NavSection>("all");
  const [selectedUniverse, setSelectedUniverse] = useState<UniverseId>("all");
  const [selectedVibe, setSelectedVibe] = useState<VibeId>("all");
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [searchSuggestion, setSearchSuggestion] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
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
    pasteMode: "smart",
    klipyApiKey: "",
    alwaysAnimateGrid: false,
  });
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

  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const newColInputRef = useRef<HTMLInputElement | null>(null);
  const appWin = getCurrentWindow();

  const hasCategoryFilters = section === "all" || section === "local";

  const showToast = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner(null), 2800);
  };

  const refreshLibrary = async (resetPage = true) => {
    try {
      const cols = await listCollections();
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
          query,
          universe: universeFilter,
          vibe: hasCategoryFilters && selectedVibe !== "all" ? selectedVibe : undefined,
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
      setGifs(res.items);
      setSearchSuggestion(res.suggestion);
      setCounts(catCounts);
      if (resetPage) setVisibleLimit(PAGE_SIZE);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    getSettings().then(setSettings).catch(console.error);
  }, []);

  useEffect(() => {
    refreshLibrary(true);
  }, [section, selectedUniverse, selectedVibe, selectedCollectionId, query]);

  useEffect(() => {
    const unlisten = listen("media-batch-ready", () => {
      refreshLibrary(false);
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [section, selectedUniverse, selectedVibe, selectedCollectionId, query]);

  // Press '/' anywhere outside an input to jump to search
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

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLimit((prev) => Math.min(gifs.length, prev + PAGE_SIZE));
        }
      },
      { rootMargin: "320px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [gifs.length]);

  const handleImportFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      const res = await importFolder(selected, false);
      showToast(
        `Imported ${res.imported} items (${res.duplicates} duplicates skipped)`
      );
      refreshLibrary(true);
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

  const handleSaveSettings = async () => {
    await saveSettings(settings);
    showToast("Settings saved");
  };

  const countForVibe = (id: string) =>
    counts.vibes.find((v) => v.vibe === id)?.count ?? 0;

  const navItems: { id: NavSection; label: string; icon: React.ReactNode }[] = [
    { id: "all", label: "Library", icon: <SquaresFour size={16} weight="duotone" /> },
    { id: "local", label: "Local", icon: <HardDrives size={16} weight="duotone" /> },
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

  const visibleGifs = gifs.slice(0, visibleLimit);

  return (
    <div className="h-screen w-screen select-none overflow-hidden bg-transparent">
      <div className="liquid-shell flex h-full w-full flex-col overflow-hidden rounded-[22px]">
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

          {section !== "discover" && section !== "settings" && (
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
                placeholder="Search by meaning, anime, character, or mood (press /)"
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
                      active ? "text-white" : "text-white/60 hover:text-white"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active"
                        transition={{ type: "spring", stiffness: 460, damping: 32 }}
                        className="absolute inset-0 rounded-xl liquid-pill-active"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2.5">
                      {item.icon}
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="liquid-surface rounded-2xl p-3.5 text-[11px] text-white/70">
              <div className="flex items-center gap-1.5 font-semibold text-violet-200">
                <Keyboard size={14} weight="duotone" />
                Global Shortcut
              </div>
              <p className="mt-1.5 leading-relaxed text-white/55">
                Press{" "}
                <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/90 border border-white/10">
                  Ctrl+Shift+G
                </kbd>{" "}
                in Discord, WhatsApp, or any app.
              </p>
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
                            active ? "text-white" : "text-white/60 hover:text-white"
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
                    Showing {visibleGifs.length} of {gifs.length}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto px-1 py-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedVibe("all")}
                    className={`relative shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                      selectedVibe === "all"
                        ? "text-white"
                        : "text-white/60 hover:text-white"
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
                          active ? "text-white" : "text-white/60 hover:text-white"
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

            {/* Collections Toolbar */}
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
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.92 }}
                    onClick={handleCreateCollection}
                    className="flex items-center gap-1 rounded-full liquid-pill-active px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus size={14} weight="bold" />
                    Create
                  </motion.button>
                </div>
              </div>
            )}

            {/* Typo / Search Suggestion Banner */}
            {searchSuggestion && query.trim() && section !== "discover" && section !== "settings" && (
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

            {section === "discover" ? (
              <DiscoverView
                onStarred={(msg) => {
                  showToast(msg);
                  refreshLibrary(false);
                }}
                onOpenSettings={() => setSection("settings")}
              />
            ) : section === "settings" ? (
              <div className="flex-1 overflow-y-auto p-1.5">
                <div className="max-w-xl space-y-4 pb-4">
                  <div className="liquid-surface rounded-2xl p-5 space-y-4">
                    <h2 className="text-sm font-semibold text-white">Picker and Behaviour</h2>

                    <label className="block space-y-1.5 text-xs">
                      <span className="text-white/70">Global Shortcut</span>
                      <input
                        value={settings.shortcut}
                        onChange={(e) =>
                          setSettings({ ...settings, shortcut: e.target.value })
                        }
                        className="w-full rounded-xl liquid-pill px-3 py-2 text-sm text-white focus:outline-none"
                      />
                    </label>

                    <label className="block space-y-1.5 text-xs">
                      <span className="text-white/70">Default Paste Format</span>
                      <select
                        value={settings.pasteMode}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            pasteMode: e.target.value as PasteMode,
                          })
                        }
                        className="w-full rounded-xl liquid-pill bg-[#17112b] px-3 py-2 text-sm text-white focus:outline-none"
                      >
                        <option value="smart">Smart (GIF Link in Discord, MP4 Loop in WhatsApp/Telegram, .gif File elsewhere)</option>
                        <option value="link">Always Native GIF Link (when available)</option>
                        <option value="mp4">Always MP4 Loop (best for WhatsApp / Telegram)</option>
                        <option value="file">Always .gif File (uploads real .gif file)</option>
                      </select>
                    </label>

                    <div className="space-y-1 pt-1">
                      <LiquidToggle
                        checked={settings.autoPaste}
                        onChange={(val) => setSettings({ ...settings, autoPaste: val })}
                        label="Auto-paste after selecting in Quick Picker"
                        description="Restores your previous app and sends Ctrl+V automatically"
                      />

                      <LiquidToggle
                        checked={settings.alwaysAnimateGrid}
                        onChange={(val) =>
                          setSettings({ ...settings, alwaysAnimateGrid: val })
                        }
                        label="Always animate all grid previews"
                        description="Plays every visible reaction at once (higher CPU/RAM usage)"
                      />
                    </div>
                  </div>

                  <div className="liquid-surface rounded-2xl p-5 space-y-4">
                    <h2 className="text-sm font-semibold text-white">
                      KLIPY Discovery API
                    </h2>
                    <label className="block space-y-1.5 text-xs">
                      <span className="text-white/70">KLIPY API Key (klipy.com)</span>
                      <input
                        type="password"
                        value={settings.klipyApiKey}
                        onChange={(e) =>
                          setSettings({ ...settings, klipyApiKey: e.target.value })
                        }
                        placeholder="Paste free KLIPY developer key..."
                        className="w-full rounded-xl liquid-pill px-3 py-2 text-sm text-white focus:outline-none"
                      />
                    </label>
                  </div>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={handleSaveSettings}
                    className="rounded-full liquid-pill-active px-5 py-2 text-xs font-semibold text-white"
                  >
                    Save Settings
                  </motion.button>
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
            ) : (
              <div className="flex-1 overflow-y-auto px-1 pt-1 pr-2">
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 content-start pb-6">
                  {visibleGifs.map((item) => (
                    <MediaTile
                      key={item.id}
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
                    />
                  ))}
                </div>
                {visibleLimit < gifs.length && (
                  <div ref={loadMoreRef} className="flex justify-center py-4">
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleLimit((prev) => Math.min(gifs.length, prev + PAGE_SIZE))
                      }
                      className="rounded-full liquid-pill px-4 py-1.5 text-xs font-medium text-white/75 hover:text-white"
                    >
                      Load more ({gifs.length - visibleLimit} remaining)
                    </button>
                  </div>
                )}
              </div>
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

        {/* Edit Modal */}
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

                <label className="block space-y-1 text-xs">
                  <span className="text-white/70">Title</span>
                  <input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-xl liquid-pill px-3 py-2 text-sm text-white focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="text-white/70">Category</span>
                    <select
                      value={editUniverse}
                      onChange={(e) => setEditUniverse(e.target.value)}
                      className="w-full rounded-xl liquid-pill bg-[#17112b] px-3 py-2 text-sm text-white focus:outline-none"
                    >
                      <option value="anime_cartoon">Anime &amp; Cartoons</option>
                      <option value="live_meme">Live &amp; Memes</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="text-white/70">Vibe</span>
                    <select
                      value={editVibe}
                      onChange={(e) => setEditVibe(e.target.value)}
                      className="w-full rounded-xl liquid-pill bg-[#17112b] px-3 py-2 text-sm text-white focus:outline-none"
                    >
                      {VIBES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {collections.length > 0 && (
                  <label className="block space-y-1 text-xs">
                    <span className="text-white/70">Add to Collection Pack</span>
                    <select
                      value={editCollectionId}
                      onChange={(e) => setEditCollectionId(e.target.value)}
                      className="w-full rounded-xl liquid-pill bg-[#17112b] px-3 py-2 text-sm text-white focus:outline-none"
                    >
                      <option value="">None</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="block space-y-1 text-xs">
                  <span className="text-white/70">Tags (comma separated)</span>
                  <input
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="w-full rounded-xl liquid-pill px-3 py-2 text-sm text-white focus:outline-none"
                  />
                </label>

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
      </div>
    </div>
  );
}
export default App;
