import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Clock,
  FilmStrip,
  Heart,
  MagnifyingGlass,
  SquaresFour,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import { copyAndUseGif, hidePicker, searchGifs } from "../api";
import type { GifItem, UniverseId, VibeId } from "../types";
import { VIBES } from "../types";
import { MediaTile } from "./MediaTile";
import { VibeIcon } from "./VibeIcon";

type QuickScope = "all" | "favorites" | "recent";
const PICKER_PAGE = 48;

export function PickerWindow() {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<QuickScope>("all");
  const [universe, setUniverse] = useState<UniverseId>("all");
  const [vibe, setVibe] = useState<VibeId>("all");
  const [items, setItems] = useState<GifItem[]>([]);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(PICKER_PAGE);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const loadItems = async (
    q: string,
    activeScope: QuickScope,
    activeUniverse: UniverseId,
    activeVibe: VibeId,
    resetLimit = true
  ) => {
    try {
      const res = await searchGifs({
        query: q,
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
    loadItems(query, scope, universe, vibe, true);
  }, [query, scope, universe, vibe]);

  useEffect(() => {
    inputRef.current?.focus();
    const unlistenOpen = listen("picker-opened", () => {
      setQuery("");
      setSelectedIdx(0);
      setVisibleLimit(PICKER_PAGE);
      loadItems("", scope, universe, vibe, true);
      setTimeout(() => inputRef.current?.focus(), 40);
    });
    const unlistenMedia = listen("media-batch-ready", () => {
      loadItems(query, scope, universe, vibe, false);
    });
    return () => {
      unlistenOpen.then((fn) => fn());
      unlistenMedia.then((fn) => fn());
    };
  }, [query, scope, universe, vibe]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;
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
  }, [items.length]);

  const handleUse = async (item: GifItem) => {
    await copyAndUseGif(item.id, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      hidePicker();
      return;
    }
    if (items.length === 0) return;

    const cols = 4;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(items.length - 1, i + cols));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - cols));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = items[selectedIdx];
      if (target) handleUse(target);
    }
  };

  const visibleItems = items.slice(0, visibleLimit);

  return (
    <div onKeyDown={handleKeyDown} className="h-screen w-screen select-none overflow-hidden bg-transparent">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 460, damping: 32 }}
        className="liquid-shell flex h-full w-full flex-col overflow-hidden rounded-[26px]"
      >
        {/* Ambient Liquid Glass glow */}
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
            placeholder="Search reactions, anime, moods, or phrases..."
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

        {/* 2-Core Category Filter Header */}
        <div className="relative z-10 flex flex-col gap-1.5 border-b border-white/10 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-full p-0.5 liquid-bar">
              {[
                { id: "all" as const, label: "All", icon: <SquaresFour size={12} weight="duotone" /> },
                { id: "favorites" as const, label: "Favs", icon: <Heart size={12} weight="duotone" /> },
                { id: "recent" as const, label: "Recent", icon: <Clock size={12} weight="duotone" /> },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScope(s.id)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-all ${
                    scope === s.id
                      ? "liquid-pill-active text-white"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  {s.icon}
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-full p-0.5 liquid-bar">
              {[
                { id: "all" as const, label: "All Types", icon: <SquaresFour size={12} weight="duotone" /> },
                { id: "anime_cartoon" as const, label: "Anime & Cartoons", icon: <FilmStrip size={12} weight="duotone" /> },
                { id: "live_meme" as const, label: "Live & Memes", icon: <VideoCamera size={12} weight="duotone" /> },
              ].map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUniverse(u.id)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-all ${
                    universe === u.id
                      ? "liquid-pill-active text-white"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  {u.icon}
                  {u.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto px-1 py-1.5">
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
        </div>

        {/* Typo / Search suggestion */}
        {suggestion && query.trim() && (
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
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-white/50">
              <p className="text-sm font-medium">No matching reactions found</p>
              <p className="mt-1 text-xs text-white/35">
                {suggestion
                  ? `Try searching for "${suggestion}" or clear a filter`
                  : "Try another keyword or clear a category filter"}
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
                    onUse={handleUse}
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
            Showing {visibleItems.length} of {items.length}
          </span>
          <span>Smart paste for Discord, WhatsApp and more</span>
        </div>
      </motion.div>
    </div>
  );
}
