import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Clock,
  FilmStrip,
  Globe,
  HardDrives,
  Heart,
  MagnifyingGlass,
  SquaresFour,
  Star,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import {
  copyAndUseGif,
  hidePicker,
  matchOwnedUrls,
  searchGifs,
  searchKlipyGifs,
  starKlipyGif,
  toggleFavorite,
  useKlipyGif,
} from "../api";
import type { ExternalGifResult, GifItem, UniverseId, VibeId } from "../types";
import { VIBES } from "../types";
import { MediaTile } from "./MediaTile";
import { VibeIcon } from "./VibeIcon";

type QuickScope = "all" | "local" | "favorites" | "recent" | "discover";
const PICKER_PAGE = 60;
const SCOPES: QuickScope[] = ["all", "local", "favorites", "recent", "discover"];

export function PickerWindow() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [scope, setScope] = useState<QuickScope>("all");
  const [universe, setUniverse] = useState<UniverseId>("all");
  const [vibe, setVibe] = useState<VibeId>("all");

  // Library state
  const [items, setItems] = useState<GifItem[]>([]);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(PICKER_PAGE);

  // KLIPY Discover state inside Quick Picker
  const [klipyResults, setKlipyResults] = useState<ExternalGifResult[]>([]);
  const [klipyPage, setKlipyPage] = useState(1);
  const [klipyHasMore, setKlipyHasMore] = useState(false);
  const [klipyLoading, setKlipyLoading] = useState(false);
  const [klipyError, setKlipyError] = useState<string | null>(null);
  const [starredMap, setStarredMap] = useState<Record<string, string>>({});

  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const klipySentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setKlipyPage(1);
    }, 320);
    return () => clearTimeout(t);
  }, [query]);

  const loadLibrary = async (
    q: string,
    activeScope: QuickScope,
    activeUniverse: UniverseId,
    activeVibe: VibeId,
    resetLimit = true
  ) => {
    if (activeScope === "discover") return;
    try {
      const res = await searchGifs({
        query: q,
        sourceType: activeScope === "local" ? "local" : undefined,
        favoritesOnly: activeScope === "favorites",
        recentOnly: activeScope === "recent",
        universe: activeUniverse !== "all" ? activeUniverse : undefined,
        vibe: activeVibe !== "all" ? activeVibe : undefined,
      });
      setItems(res.items);
      setSuggestion(res.suggestion);
      if (resetLimit) {
        setVisibleLimit(PICKER_PAGE);
        setSelectedIdx(0);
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
      if (klipyPage === 1) setKlipyLoading(true);
      setKlipyError(null);
      try {
        const res = await searchKlipyGifs(debouncedQuery, klipyPage);
        if (cancelled) return;
        setKlipyResults((prev) =>
          klipyPage === 1 ? res.results : [...prev, ...res.results]
        );
        setKlipyHasMore(res.hasMore);
        if (klipyPage === 1) setSelectedIdx(0);
        const urls = res.results.map((r) => r.downloadUrl);
        if (urls.length > 0) {
          matchOwnedUrls(urls)
            .then((matches) => {
              if (cancelled) return;
              setStarredMap((prev) => {
                const next = { ...prev };
                for (const r of res.results) {
                  if (matches[r.downloadUrl]) next[r.id] = matches[r.downloadUrl];
                }
                return next;
              });
            })
            .catch(() => {});
        }
      } catch (e) {
        if (!cancelled) {
          setKlipyError(String(e));
          if (klipyPage === 1) setKlipyResults([]);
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
      setVisibleLimit(PICKER_PAGE);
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

  // Infinite scroll for library grid
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || scope === "discover") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLimit((prev) => Math.min(items.length, prev + PICKER_PAGE));
        }
      },
      { rootMargin: "220px" }
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [items.length, scope]);

  // Infinite scroll for KLIPY Discover grid
  useEffect(() => {
    const el = klipySentinelRef.current;
    if (!el || scope !== "discover" || !klipyHasMore || klipyLoading) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setKlipyPage((p) => p + 1);
        }
      },
      { rootMargin: "240px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scope, klipyHasMore, klipyLoading, klipyResults.length]);

  const handleUseLibrary = async (item: GifItem) => {
    await copyAndUseGif(item.id, true);
  };

  const handleUseKlipy = async (item: ExternalGifResult) => {
    await useKlipyGif(item);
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

    const cols = 4;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(activeCount - 1, i + 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(activeCount - 1, i + cols));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - cols));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (scope === "discover") {
        const target = klipyResults[selectedIdx];
        if (target) handleUseKlipy(target);
      } else {
        const target = items[selectedIdx];
        if (target) handleUseLibrary(target);
      }
    }
  };

  const visibleItems = items.slice(0, visibleLimit);

  const scopeButtons: { id: QuickScope; label: string; icon: React.ReactNode }[] = [
    { id: "all", label: "All", icon: <SquaresFour size={12} weight="duotone" /> },
    { id: "local", label: "Local", icon: <HardDrives size={12} weight="duotone" /> },
    { id: "favorites", label: "Favs", icon: <Heart size={12} weight="duotone" /> },
    { id: "recent", label: "Recent", icon: <Clock size={12} weight="duotone" /> },
    { id: "discover", label: "Discover", icon: <Globe size={12} weight="duotone" /> },
  ];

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
                ? "Search KLIPY GIFs (Tab to switch scope)..."
                : "Search reactions, anime, or moods (Tab to switch scope)..."
            }
            className="w-full bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-full p-1 text-white/50 hover:bg-white/10 hover:text-white"
            >
              <X size={14} weight="bold" />
            </button>
          )}
          <button
            type="button"
            onClick={() => hidePicker()}
            className="rounded-full px-2.5 py-0.5 text-[11px] font-medium text-white/55 hover:bg-white/10 hover:text-white border border-white/10"
          >
            Esc
          </button>
        </div>

        {/* Filter Header */}
        <div className="relative z-10 flex flex-col gap-1.5 border-b border-white/10 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-0.5 rounded-full p-0.5 liquid-bar">
              {scopeButtons.map((s) => {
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
                      active ? "text-white" : "text-white/60 hover:text-white"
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
              })}
            </div>

            {scope !== "discover" && (
              <div className="flex items-center gap-0.5 rounded-full p-0.5 liquid-bar">
                {[
                  { id: "all" as const, label: "All", icon: <SquaresFour size={12} weight="duotone" /> },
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
                        active ? "text-white" : "text-white/60 hover:text-white"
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
          </div>

          {scope !== "discover" && (
            <div className="flex items-center gap-1.5 overflow-x-auto px-1 py-1">
              <button
                type="button"
                onClick={() => setVibe("all")}
                className={`relative shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  vibe === "all" ? "text-white" : "text-white/60 hover:text-white"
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
                      active ? "text-white" : "text-white/60 hover:text-white"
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
        {scope !== "discover" && suggestion && query.trim() && (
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
        <div className="relative z-10 flex-1 overflow-y-auto p-3.5">
          {scope === "discover" ? (
            klipyError ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-amber-200/85 px-6">
                <p className="text-xs font-medium">{klipyError}</p>
              </div>
            ) : klipyLoading && klipyResults.length === 0 ? (
              <div className="grid grid-cols-4 gap-2.5 content-start">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="aspect-square animate-pulse rounded-2xl bg-white/5" />
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-2.5 content-start pb-2">
                  {klipyResults.map((item, idx) => {
                    const isStarred = Boolean(starredMap[item.id]);
                    const isSelected = idx === selectedIdx;
                    return (
                      <div
                        key={item.id}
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
                          loading="lazy"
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
                      </div>
                    );
                  })}
                </div>
                {klipyHasMore && <div ref={klipySentinelRef} className="h-8" />}
              </>
            )
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-white/50">
              <p className="text-sm font-medium">No matching reactions</p>
              <p className="mt-1 text-xs text-white/35">
                {suggestion
                  ? `Try "${suggestion}" or press Tab for Discover`
                  : "Try another keyword or press Tab for Discover"}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2.5 content-start pb-2">
                {visibleItems.map((item, idx) => (
                  <MediaTile
                    key={item.id}
                    item={item}
                    compact
                    selected={idx === selectedIdx}
                    onUse={handleUseLibrary}
                  />
                ))}
              </div>
              {visibleLimit < items.length && (
                <div ref={loadMoreRef} className="flex justify-center py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleLimit((prev) => Math.min(items.length, prev + PICKER_PAGE))
                    }
                    className="rounded-full liquid-pill px-3.5 py-1 text-[11px] font-medium text-white/75 hover:text-white"
                  >
                    Load more ({items.length - visibleLimit} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 px-4 py-2 text-[11px] text-white/50">
          <span>
            {scope === "discover"
              ? `${klipyResults.length} KLIPY results`
              : `${visibleItems.length} of ${items.length}`}
          </span>
          <span>Tab switch • Arrows move • Enter paste</span>
        </div>
      </motion.div>
    </div>
  );
}
