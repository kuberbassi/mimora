import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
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
  matchOwnedUrls,
  searchGifs,
  searchKlipyGifs,
  starKlipyGif,
  toggleFavorite,
  useKlipyGif,
} from "../api";
import type {
  AppSettings,
  ExternalGifResult,
  GifItem,
  UniverseId,
  VibeId,
} from "../types";
import { VIBES } from "../types";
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
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [scope, setScope] = useState<QuickScope>("all");
  const [universe, setUniverse] = useState<UniverseId>("all");
  const [vibe, setVibe] = useState<VibeId>("all");

  const [alwaysAnimateGrid, setAlwaysAnimateGrid] = useState(true);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  // Library state
  const [items, setItems] = useState<GifItem[]>([]);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  // KLIPY Discover state inside Quick Picker
  const [klipyResults, setKlipyResults] = useState<ExternalGifResult[]>([]);
  const [klipyPage, setKlipyPage] = useState(1);
  const [klipyHasMore, setKlipyHasMore] = useState(false);
  const [klipyLoading, setKlipyLoading] = useState(false);
  const [klipyError, setKlipyError] = useState<string | null>(null);
  const [starredMap, setStarredMap] = useState<Record<string, string>>({});
  const [copiedKlipyId, setCopiedKlipyId] = useState<string | null>(null);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const loadSeqRef = useRef(0);

  const isCategoryScope = scope === "all" || scope === "local" || scope === "favorites";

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

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setKlipyPage(1);
      if (scope === "discover" && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }, 320);
    return () => clearTimeout(t);
  }, [query, scope]);

  const loadLibrary = async (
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
  };

  useEffect(() => {
    loadLibrary(query, scope, universe, vibe, true);
  }, [query, scope, universe, vibe]);

  // Load KLIPY results when in Discover scope
  useEffect(() => {
    if (scope !== "discover") return;
    let cancelled = false;
    (async () => {
      setKlipyLoading(true);
      setKlipyError(null);
      try {
        const res = await searchKlipyGifs(debouncedQuery, klipyPage);
        if (cancelled) return;
        setKlipyResults((prev) => {
          if (klipyPage === 1) return res.results;
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...res.results.filter((r) => !seen.has(r.id))];
        });
        setKlipyHasMore(res.hasMore);
        const urls = res.results.map((r) => r.downloadUrl);
        if (urls.length > 0) {
          matchOwnedUrls(urls)
            .then((matches) => {
              if (cancelled) return;
              setStarredMap((prev) => {
                const next = { ...prev };
                for (const item of res.results) {
                  if (matches[item.downloadUrl]) {
                    next[item.id] = matches[item.downloadUrl];
                  }
                }
                return next;
              });
            })
            .catch(() => {});
        }
      } catch (e) {
        if (!cancelled) {
          setKlipyError(String(e));
        }
      } finally {
        if (!cancelled) setKlipyLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scope, debouncedQuery, klipyPage]);

  useEffect(() => {
    inputRef.current?.focus();
    const unlistenOpen = listen("picker-opened", () => {
      setQuery("");
      setDebouncedQuery("");
      setKlipyPage(1);
      setSelectedIdx(0);
      getSettings()
        .then((s) => {
          setAlwaysAnimateGrid(s.alwaysAnimateGrid);
          setSettingsLoaded(true);
        })
        .catch(() => {});
      loadLibrary("", scope, universe, vibe, true);
      setTimeout(() => inputRef.current?.focus(), 40);
    });
    const unlistenMedia = listen("media-batch-ready", () => {
      loadLibrary(query, scope, universe, vibe, false);
    });
    return () => {
      unlistenOpen.then((fn) => fn());
      unlistenMedia.then((fn) => fn());
    };
  }, [query, scope, universe, vibe]);

  const handleUseLibrary = async (item: GifItem) => {
    await copyAndUseGif(item.id, true);
  };

  const handleUseKlipy = async (item: ExternalGifResult) => {
    setCopiedKlipyId(item.id);
    await useKlipyGif(item, true);
    setCopiedKlipyId(null);
  };

  const handleStarKlipy = async (item: ExternalGifResult) => {
    const existing = starredMap[item.id];
    if (existing) {
      const fav = await toggleFavorite(existing);
      if (!fav) {
        setStarredMap((prev) => {
          const copy = { ...prev };
          delete copy[item.id];
          return copy;
        });
      }
      return;
    }
    const gifId = await starKlipyGif(item);
    setStarredMap((prev) => ({ ...prev, [item.id]: gifId }));
  };

  const handleClearRecent = async () => {
    await clearRecentHistory();
    setItems([]);
  };

  const activeCount = scope === "discover" ? klipyResults.length : items.length;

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
      e.preventDefault();
      if (scope === "discover") {
        const picked = klipyResults[selectedIdx];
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
        initial={{ opacity: 0, scale: 0.96, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 460, damping: 32 }}
        className="liquid-shell flex h-full w-full flex-col overflow-hidden rounded-[26px]"
      >
        <div className="pointer-events-none absolute -top-20 -left-16 h-56 w-56 rounded-full bg-violet-600/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-12 h-64 w-64 rounded-full bg-fuchsia-600/20 blur-3xl" />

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
            {/* Scopes: library group cleanly separated from Recent & Discover */}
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
              <span className="rounded-full liquid-bar px-2.5 py-1 text-[10px] font-medium text-white/60">
                Powered by KLIPY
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

        {/* Typo suggestion */}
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
          klipyError ? (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center text-center text-amber-200/85 px-6">
              <p className="text-xs font-medium">{klipyError}</p>
            </div>
          ) : klipyLoading && klipyResults.length === 0 ? (
            <div className="relative z-10 flex-1 overflow-y-auto p-3.5">
              <div className="grid grid-cols-4 gap-2.5 content-start">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="aspect-square animate-pulse rounded-2xl bg-white/5" />
                ))}
              </div>
            </div>
          ) : (
            <VirtualMediaGrid
              items={klipyResults}
              variant="picker"
              scrollContainerRef={scrollContainerRef}
              activeIndex={selectedIdx}
              hasMore={klipyHasMore && !klipyLoading}
              onEndReached={() => setKlipyPage((p) => p + 1)}
              getKey={(item, idx) => `${item.id}-${idx}`}
              renderItem={(item, idx) => {
                const isStarred = Boolean(starredMap[item.id]);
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
                    <img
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
                        handleStarKlipy(item);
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
                klipyLoading && klipyResults.length > 0 ? (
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
              />
            )}
          />
        )}

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 px-4 py-2 text-[11px] text-white/50">
          <span>
            {scope === "discover"
              ? `${klipyResults.length} KLIPY results`
              : `${items.length} clips`}
          </span>
          <span>Tab switch • Arrows move • Enter paste</span>
        </div>
      </motion.div>
    </div>
  );
}
