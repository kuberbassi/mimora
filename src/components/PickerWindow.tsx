import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Check,
  Clock,
  FilmStrip,
  Globe,
  HardDrives,
  Heart,
  MagnifyingGlass,
  SquaresFour,
  Star,
  Trash,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import {
  clearRecentHistory,
  copyAndUseGif,
  getSettings,
  hidePicker,
  pickerReady,
  searchGifs,
  setFavorite,
  useKlipyGif,
} from "../api";
import { useKlipyDiscover } from "../hooks/useKlipyDiscover";
import poweredByKlipy from "../assets/powered-by-klipy.svg";
import type {
  AppSettings,
  ExternalGifResult,
  GifItem,
  UniverseId,
  VibeId,
} from "../types";
import { VIBES } from "../types";
import { FlushableGifImg } from "./FlushableGifImg";
import { MediaTile } from "./MediaTile";
import { VibeIcon } from "./VibeIcon";
import { VirtualMediaGrid } from "./VirtualMediaGrid";

type QuickScope = "all" | "local" | "favorites" | "recent" | "discover";
const SCOPES: QuickScope[] = ["all", "local", "favorites", "recent", "discover"];
const LIBRARY_SCOPES: { id: QuickScope; label: string; icon: React.ReactNode }[] = [
  { id: "all", label: "Library", icon: <SquaresFour size={12} weight="duotone" /> },
  { id: "local", label: "Local", icon: <HardDrives size={12} weight="duotone" /> },
  { id: "favorites", label: "Favs", icon: <Heart size={12} weight="duotone" /> },
];
const UTILITY_SCOPES: { id: QuickScope; label: string; icon: React.ReactNode }[] = [
  { id: "recent", label: "Recent", icon: <Clock size={12} weight="duotone" /> },
  { id: "discover", label: "Discover", icon: <Globe size={12} weight="duotone" /> },
];

export function PickerWindow() {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<QuickScope>("all");
  const [universe, setUniverse] = useState<UniverseId>("all");
  const [vibe, setVibe] = useState<VibeId>("all");

  const [alwaysAnimateGrid, setAlwaysAnimateGrid] = useState(true);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const [items, setItems] = useState<GifItem[]>([]);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [copiedKlipyId, setCopiedKlipyId] = useState<string | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const loadSeqRef = useRef(0);

  const isCategoryScope = scope === "all" || scope === "local" || scope === "favorites";
  const klipy = useKlipyDiscover({
    enabled: isOpen && scope === "discover",
    query,
    debounceMs: 320,
  });

  const liveStateRef = useRef({ isOpen, query, scope, universe, vibe });
  liveStateRef.current = { isOpen, query, scope, universe, vibe };

  useEffect(() => {
    getSettings()
      .then((s) => {
        setAlwaysAnimateGrid(s.alwaysAnimateGrid);
        setSettingsLoaded(true);
      })
      .catch(() => setSettingsLoaded(true));

    const unlistenSettings = listen<AppSettings>("settings-changed", (ev) => {
      if (ev.payload) {
        setAlwaysAnimateGrid(ev.payload.alwaysAnimateGrid);
        setSettingsLoaded(true);
      }
    });
    return () => {
      unlistenSettings.then((fn) => fn());
    };
  }, []);

  const loadLibrary = useCallback(
    async (
      q: string,
      activeScope: QuickScope,
      activeUniverse: UniverseId,
      activeVibe: VibeId,
      resetScroll = true
    ) => {
      if (activeScope === "discover") return;
      const useCategoryFilters =
        activeScope === "all" || activeScope === "local" || activeScope === "favorites";
      const seq = ++loadSeqRef.current;
      try {
        const res = await searchGifs({
          query: q,
          sourceType: activeScope === "local" ? "local" : undefined,
          favoritesOnly: activeScope === "favorites",
          recentOnly: activeScope === "recent",
          universe: useCategoryFilters && activeUniverse !== "all" ? activeUniverse : undefined,
          vibe: useCategoryFilters && activeVibe !== "all" ? activeVibe : undefined,
        });
        if (seq !== loadSeqRef.current) return;
        setItems(res.items);
        setSuggestion(res.suggestion);
        if (resetScroll) {
          setSelectedIdx(0);
          if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = 0;
          }
        }
      } catch (err) {
        console.error("Failed to load picker items:", err);
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    loadLibrary(query, scope, universe, vibe, true);
  }, [isOpen, query, scope, universe, vibe, loadLibrary]);

  useEffect(() => {
    if (isOpen && scope === "discover" && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [isOpen, klipy.debouncedQuery, scope]);

  useEffect(() => {
    const pickerWin = getCurrentWindow();
    pickerReady()
      .then((shouldOpen) => {
        if (shouldOpen) {
          setIsOpen(true);
          setSelectedIdx(0);
          setTimeout(() => inputRef.current?.focus(), 30);
        }
      })
      .catch(() => {});

    pickerWin
      .isVisible()
      .then((visible) => {
        if (visible) {
          setIsOpen(true);
          pickerWin.setFocus().catch(() => {});
          setTimeout(() => inputRef.current?.focus(), 40);
        }
      })
      .catch(() => {});

    inputRef.current?.focus();
    const unlistenOpen = listen("picker-opened", () => {
      setIsOpen(true);
      setQuery("");
      klipy.resetPagination();
      setSelectedIdx(0);
      getSettings()
        .then((s) => {
          setAlwaysAnimateGrid(s.alwaysAnimateGrid);
          setSettingsLoaded(true);
        })
        .catch(() => {});
      setTimeout(() => inputRef.current?.focus(), 40);
    });
    const unlistenClosed = listen("picker-closed", () => {
      setIsOpen(false);
      setItems([]);
      klipy.clearResults();
    });
    let batchTimer: number | null = null;
    const refreshIfOpen = () => {
      const cur = liveStateRef.current;
      if (cur.isOpen && cur.scope !== "discover") {
        loadLibrary(cur.query, cur.scope, cur.universe, cur.vibe, false);
      }
    };
    const refreshDebounced = () => {
      if (batchTimer !== null) return;
      batchTimer = window.setTimeout(() => {
        batchTimer = null;
        refreshIfOpen();
      }, 650);
    };
    const unlistenMedia = listen("media-batch-ready", refreshDebounced);
    const unlistenLibrary = listen("library-changed", refreshIfOpen);
    return () => {
      if (batchTimer !== null) window.clearTimeout(batchTimer);
      unlistenOpen.then((fn) => fn());
      unlistenClosed.then((fn) => fn());
      unlistenMedia.then((fn) => fn());
      unlistenLibrary.then((fn) => fn());
    };
  }, [loadLibrary]);

  const handleUseLibrary = useCallback(async (item: GifItem) => {
    try {
      await copyAndUseGif(item.id, true);
    } catch (err) {
      console.error("Copy failed:", err);
    }
  }, []);

  const handleToggleFavorite = useCallback(async (item: GifItem) => {
    const nextFav = !item.isFavorite;
    setItems((prev) =>
      liveStateRef.current.scope === "favorites" && !nextFav
        ? prev.filter((g) => g.id !== item.id)
        : prev.map((g) => (g.id === item.id ? { ...g, isFavorite: nextFav } : g))
    );
    try {
      await setFavorite(item.id, nextFav);
    } catch (err) {
      setItems((prev) =>
        prev.some((g) => g.id === item.id)
          ? prev.map((g) => (g.id === item.id ? { ...g, isFavorite: !nextFav } : g))
          : [...prev, item]
      );
      console.error("Favorite toggle failed:", err);
    }
  }, []);

  const handleUseKlipy = async (item: ExternalGifResult) => {
    try {
      setCopiedKlipyId(item.id);
      await useKlipyGif(item, true);
    } catch (err) {
      klipy.setError(String(err));
    } finally {
      setCopiedKlipyId(null);
    }
  };

  const handleClearRecent = async () => {
    const prev = items;
    setItems([]);
    try {
      await clearRecentHistory();
    } catch (err) {
      setItems(prev);
      console.error("Failed to clear history:", err);
    }
  };

  const activeCount = scope === "discover" ? klipy.results.length : items.length;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (query) {
        setQuery("");
      } else {
        hidePicker();
      }
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const idx = SCOPES.indexOf(scope);
      const next = SCOPES[(idx + (e.shiftKey ? SCOPES.length - 1 : 1)) % SCOPES.length];
      setScope(next);
      setSelectedIdx(0);
      return;
    }
    if (activeCount === 0) return;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(activeCount - 1, i + 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(activeCount - 1, i + 4));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 4));
    } else if (e.key === "Enter") {
      if ((e.target as HTMLElement)?.tagName === "BUTTON") return;
      e.preventDefault();
      if (scope === "discover") {
        const picked = klipy.results[selectedIdx];
        if (picked) handleUseKlipy(picked);
      } else {
        const picked = items[selectedIdx];
        if (picked) handleUseLibrary(picked);
      }
    }
  };

  const renderScopePill = (s: { id: QuickScope; label: string; icon: React.ReactNode }) => {
    const active = scope === s.id;
    return (
      <button
        key={s.id}
        type="button"
        onClick={() => {
          setScope(s.id);
          setSelectedIdx(0);
        }}
        className={`relative flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
          active ? "text-white" : "text-white/60 hover:bg-white/[0.08] hover:text-white"
        }`}
      >
        {active && (
          <motion.span
            layoutId="picker-scope-pill"
            transition={{ type: "spring", stiffness: 480, damping: 32 }}
            className="absolute inset-0 rounded-full liquid-pill-active"
          />
        )}
        <span className="relative z-10 flex items-center gap-1">
          {s.icon}
          {s.label}
        </span>
      </button>
    );
  };

  return (
    <div onKeyDown={handleKeyDown} className="h-screen w-screen select-none overflow-hidden bg-transparent">
      <motion.div
        initial={{ opacity: 1, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 34 }}
        className="liquid-shell flex h-full w-full flex-col overflow-hidden rounded-[26px]"
      >
        <div
          className="pointer-events-none absolute -top-24 -left-20 h-72 w-72 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(139, 92, 246, 0.24) 0%, rgba(139, 92, 246, 0) 70%)",
          }}
        />
        <div
          className="pointer-events-none absolute -bottom-28 -right-16 h-80 w-80 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(217, 70, 239, 0.2) 0%, rgba(217, 70, 239, 0) 70%)",
          }}
        />

        {/* Search Bar */}
        <div
          data-tauri-drag-region
          className="relative z-10 flex items-center gap-2.5 border-b border-white/10 px-4 py-3"
        >
          <MagnifyingGlass size={16} weight="bold" className="text-violet-300 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              scope === "discover"
                ? "Search KLIPY"
                : scope === "recent"
                  ? "Filter recently used..."
                  : "Search reactions, anime, or moods (Tab to switch scope)..."
            }
            className="w-full bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-full p-1 text-white/55 hover:bg-white/15 hover:text-white"
            >
              <X size={14} weight="bold" />
            </button>
          )}
          <button
            type="button"
            onClick={() => hidePicker()}
            className="rounded-full liquid-pill px-2.5 py-0.5 text-[11px] font-medium text-white/75 hover:text-white"
          >
            Esc
          </button>
        </div>

        {/* Filter Header */}
        <div className="relative z-10 flex flex-col gap-1.5 border-b border-white/10 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-full p-0.5 liquid-bar">
              {LIBRARY_SCOPES.map(renderScopePill)}
              <span className="mx-0.5 h-3.5 w-px bg-white/12" aria-hidden="true" />
              {UTILITY_SCOPES.map(renderScopePill)}
            </div>

            {isCategoryScope && (
              <div className="flex items-center gap-0.5 rounded-full p-0.5 liquid-bar">
                {[
                  { id: "all" as const, label: "All Types", icon: <SquaresFour size={12} weight="duotone" /> },
                  { id: "anime_cartoon" as const, label: "Anime", icon: <FilmStrip size={12} weight="duotone" /> },
                  { id: "live_meme" as const, label: "Live", icon: <VideoCamera size={12} weight="duotone" /> },
                ].map((u) => {
                  const active = universe === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setUniverse(u.id)}
                      className={`relative flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? "text-white"
                          : "text-white/60 hover:bg-white/[0.08] hover:text-white"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="picker-universe-pill"
                          transition={{ type: "spring", stiffness: 480, damping: 32 }}
                          className="absolute inset-0 rounded-full liquid-pill-active"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-1">
                        {u.icon}
                        {u.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {scope === "recent" && items.length > 0 && (
              <button
                type="button"
                onClick={handleClearRecent}
                className="flex items-center gap-1 rounded-full liquid-pill px-2.5 py-1 text-[11px] font-medium text-rose-200/90 hover:text-white"
              >
                <Trash size={12} weight="bold" />
                Clear History
              </button>
            )}

            {scope === "discover" && (
              <span className="inline-flex items-center rounded-full liquid-bar px-2.5 py-1">
                <img src={poweredByKlipy} alt="Powered by KLIPY" className="block h-3 w-auto" />
              </span>
            )}
          </div>

          {isCategoryScope && (
            <div className="flex items-center gap-1.5 overflow-x-auto px-1 py-1">
              <button
                type="button"
                onClick={() => setVibe("all")}
                className={`relative shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  vibe === "all"
                    ? "text-white"
                    : "text-white/60 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                {vibe === "all" && (
                  <motion.span
                    layoutId="picker-vibe-pill"
                    transition={{ type: "spring", stiffness: 480, damping: 32 }}
                    className="absolute inset-0 rounded-full liquid-pill-active"
                  />
                )}
                <span className="relative z-10">All Vibes</span>
              </button>
              {VIBES.map((v) => {
                const active = vibe === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVibe(v.id)}
                    className={`relative shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "text-white"
                        : "text-white/60 hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="picker-vibe-pill"
                        transition={{ type: "spring", stiffness: 480, damping: 32 }}
                        className="absolute inset-0 rounded-full liquid-pill-active"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1">
                      <VibeIcon vibe={v.id} size={12} weight="duotone" />
                      {v.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {isCategoryScope && suggestion && query.trim() && (
          <div className="relative z-10 flex items-center gap-2 border-b border-white/8 bg-white/[0.03] px-4 py-1.5 text-[11px] text-white/65">
            <span>Did you mean</span>
            <button
              type="button"
              onClick={() => setQuery(suggestion)}
              className="rounded-full liquid-pill-active px-2.5 py-0.5 text-[11px] font-semibold text-white"
            >
              {suggestion}
            </button>
          </div>
        )}

        {/* Grid */}
        {scope === "discover" ? (
          klipy.error ? (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center text-center text-amber-200/85 px-6">
              <p className="text-xs font-medium">{klipy.error}</p>
            </div>
          ) : klipy.loading && klipy.results.length === 0 ? (
            <div className="relative z-10 flex-1 overflow-y-auto p-3.5">
              <div className="grid grid-cols-4 gap-2.5 content-start">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="aspect-square animate-pulse rounded-2xl bg-white/5" />
                ))}
              </div>
            </div>
          ) : (
            <VirtualMediaGrid
              items={klipy.results}
              variant="picker"
              scrollContainerRef={scrollContainerRef}
              activeIndex={selectedIdx}
              hasMore={klipy.hasMore && !klipy.loading && !klipy.loadingMore}
              onEndReached={klipy.loadNextPage}
              getKey={(item, idx) => `${item.id}-${idx}`}
              renderItem={(item, idx) => {
                const isStarred = klipy.isItemStarred(item.id);
                const isSelected = idx === selectedIdx;
                const isCopied = copiedKlipyId === item.id;
                return (
                  <div
                    onClick={() => handleUseKlipy(item)}
                    className={`group relative aspect-square overflow-hidden rounded-2xl cursor-pointer liquid-card ${
                      isSelected
                        ? "ring-2 ring-violet-400/95 shadow-[0_0_20px_rgba(167,139,250,0.45)]"
                        : ""
                    }`}
                  >
                    <FlushableGifImg
                      src={item.previewUrl}
                      alt={item.title}
                      loading="eager"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.15 }}
                      whileTap={{ scale: 0.85 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        klipy.toggleStar(item);
                      }}
                      aria-label={isStarred ? "Unstar" : "Star"}
                      className={`absolute top-2 right-2 z-10 rounded-full p-1.5 border backdrop-blur-md transition-colors ${
                        isStarred
                          ? "bg-amber-400 border-amber-200/80 text-black opacity-100"
                          : "bg-black/60 border-white/15 text-amber-300/85 opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      <Star size={12} weight={isStarred ? "fill" : "bold"} />
                    </motion.button>
                    {isCopied && (
                      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-violet-600/35">
                        <Check size={18} weight="bold" className="text-white" />
                      </div>
                    )}
                  </div>
                );
              }}
              footer={
                klipy.loadingMore ? (
                  <div className="flex h-8 items-center justify-center">
                    <span className="text-[11px] text-white/45">Loading more...</span>
                  </div>
                ) : undefined
              }
            />
          )
        ) : items.length === 0 ? (
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center text-center text-white/50">
            <p className="text-sm font-medium">
              {scope === "recent" ? "No recent history yet" : "No matching reactions"}
            </p>
            <p className="mt-1 text-xs text-white/35">
              {suggestion
                ? `Try "${suggestion}" or press Tab for Discover`
                : "Try another keyword or press Tab for Discover"}
            </p>
          </div>
        ) : !settingsLoaded ? (
          <div className="relative z-10 flex-1" />
        ) : (
          <VirtualMediaGrid
            items={items}
            variant="picker"
            scrollContainerRef={scrollContainerRef}
            activeIndex={selectedIdx}
            getKey={(item) => item.id}
            renderItem={(item, idx) => (
              <MediaTile
                item={item}
                compact
                alwaysAnimate={alwaysAnimateGrid}
                selected={idx === selectedIdx}
                onUse={handleUseLibrary}
                onToggleFavorite={handleToggleFavorite}
              />
            )}
          />
        )}

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 px-4 py-2 text-[11px] text-white/50">
          <span>
            {scope === "discover" ? `${klipy.results.length} KLIPY results` : `${items.length} clips`}
          </span>
          <span>Tab switch • Arrows move • Enter paste</span>
        </div>
      </motion.div>
    </div>
  );
}
