import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  FilmStrip,
  Heart,
  VideoCamera,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { mediaUrl, toggleFavorite, updateGifMetadata } from "../api";
import type { GifItem } from "../types";
import { VIBES } from "../types";
import { VibeIcon } from "./VibeIcon";

interface TriageViewProps {
  items: GifItem[];
  onUpdated: () => void;
  onToast: (msg: string) => void;
}

const ASSIGNABLE_VIBES = VIBES.filter((v) => v.id !== "general");

export function TriageView({ items, onUpdated, onToast }: TriageViewProps) {
  const [index, setIndex] = useState(0);
  const [sortedCount, setSortedCount] = useState(0);
  const [titleDraft, setTitleDraft] = useState("");
  const [universeDraft, setUniverseDraft] = useState("live_meme");
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const current = items[index] ?? null;

  useEffect(() => {
    if (index >= items.length && items.length > 0) {
      setIndex(items.length - 1);
    }
  }, [items.length, index]);

  useEffect(() => {
    if (current) {
      setTitleDraft(current.title);
      setUniverseDraft(current.universe || "live_meme");
    }
  }, [current?.id]);

  const assignVibe = async (vibeId: string) => {
    if (!current) return;
    await updateGifMetadata(
      current.id,
      titleDraft.trim() || current.title,
      universeDraft,
      vibeId,
      current.tags
    );
    setSortedCount((c) => c + 1);
    onToast(`Tagged "${titleDraft.trim() || current.title}"`);
    onUpdated();
  };

  const saveRenameAndNext = async () => {
    if (!current) return;
    await updateGifMetadata(
      current.id,
      titleDraft.trim() || current.title,
      universeDraft,
      current.primaryVibe,
      current.tags
    );
    onUpdated();
    setIndex((i) => Math.min(items.length - 1, i + 1));
  };

  const handleUniverseSwitch = async (nextU: "anime_cartoon" | "live_meme") => {
    setUniverseDraft(nextU);
    if (!current) return;
    await updateGifMetadata(
      current.id,
      titleDraft.trim() || current.title,
      nextU,
      current.primaryVibe,
      current.tags
    );
    onUpdated();
  };

  const handleFav = async () => {
    if (!current) return;
    await toggleFavorite(current.id);
    onUpdated();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current) return;
      const inInput = (e.target as HTMLElement)?.tagName === "INPUT";
      if (inInput) {
        if (e.key === "Escape") {
          titleInputRef.current?.blur();
        }
        return;
      }

      if (e.key >= "1" && e.key <= "7") {
        e.preventDefault();
        const vibe = ASSIGNABLE_VIBES[Number(e.key) - 1];
        if (vibe) assignVibe(vibe.id);
      } else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setIndex((i) => (items.length > 0 ? (i + 1) % items.length : 0));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIndex((i) => (items.length > 0 ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key.toLowerCase() === "a") {
        e.preventDefault();
        handleUniverseSwitch("anime_cartoon");
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        handleUniverseSwitch("live_meme");
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        handleFav();
      } else if (e.key === "Enter" || e.key.toLowerCase() === "n") {
        e.preventDefault();
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, items.length, titleDraft, universeDraft]);

  if (!current) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <CheckCircle size={40} weight="duotone" className="mb-3 text-emerald-300" />
        <p className="text-base font-semibold text-white">Triage Queue Clear</p>
        <p className="mt-1 max-w-sm text-xs text-white/50">
          Every reaction in your library has been categorized into a vibe. Sorted {sortedCount} items this session.
        </p>
      </div>
    );
  }

  const isVideo = current.mimeType.startsWith("video/");
  const rawSrc = mediaUrl(current.localPath);

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-hidden">
      {/* Top progress bar */}
      <div className="flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-white">Triage Queue</span>
          <span className="rounded-full liquid-bar px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
            {items.length} remaining
          </span>
          {sortedCount > 0 && (
            <span className="rounded-full bg-emerald-500/20 border border-emerald-400/25 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
              {sortedCount} sorted
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-white/50">
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-white/85">1-7</kbd>
          <span>assign vibe</span>
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-white/85 ml-2">Enter</kbd>
          <span>rename</span>
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-white/85 ml-2">Arrows</kbd>
          <span>skip</span>
        </div>
      </div>

      {/* Main Triage Card */}
      <div className="grid flex-1 grid-cols-1 gap-5 overflow-hidden lg:grid-cols-12">
        {/* Left: Crisp HD Preview */}
        <div className="lg:col-span-7 flex flex-col items-center justify-center overflow-hidden rounded-3xl liquid-surface p-4 relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl bg-black/30"
            >
              {isVideo ? (
                <video
                  src={rawSrc}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="max-h-full max-w-full rounded-2xl object-contain"
                />
              ) : (
                <img
                  src={rawSrc}
                  alt={current.title}
                  className="max-h-full max-w-full rounded-2xl object-contain"
                />
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-3 flex w-full items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)}
              className="flex items-center gap-1.5 rounded-full liquid-pill px-3.5 py-1.5 text-xs font-medium text-white/80 hover:text-white"
            >
              <ArrowLeft size={13} weight="bold" /> Previous
            </button>
            <span className="text-[11px] font-medium text-white/45 truncate max-w-xs">
              {current.filename}
            </span>
            <button
              type="button"
              onClick={() => setIndex((i) => (i + 1) % items.length)}
              className="flex items-center gap-1.5 rounded-full liquid-pill px-3.5 py-1.5 text-xs font-medium text-white/80 hover:text-white"
            >
              Skip <ArrowRight size={13} weight="bold" />
            </button>
          </div>
        </div>

        {/* Right: One-Key Controls */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 overflow-y-auto rounded-3xl liquid-surface p-5">
          <div className="space-y-4">
            {/* Title */}
            <div>
              <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                Name (press Enter to edit)
              </span>
              <input
                ref={titleInputRef}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    saveRenameAndNext();
                    titleInputRef.current?.blur();
                  }
                }}
                className="h-10 w-full rounded-xl liquid-pill px-3.5 text-xs font-medium text-white focus:outline-none focus:ring-1 focus:ring-violet-400/60"
              />
            </div>

            {/* Category + Favourite */}
            <div>
              <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                Category &amp; Star
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleUniverseSwitch("anime_cartoon")}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    universeDraft === "anime_cartoon"
                      ? "liquid-pill-active text-white"
                      : "liquid-pill text-white/70 hover:text-white"
                  }`}
                >
                  <FilmStrip size={14} weight="duotone" />
                  Anime &amp; Cartoons
                  <kbd className="ml-1 rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">
                    A
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={() => handleUniverseSwitch("live_meme")}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    universeDraft === "live_meme"
                      ? "liquid-pill-active text-white"
                      : "liquid-pill text-white/70 hover:text-white"
                  }`}
                >
                  <VideoCamera size={14} weight="duotone" />
                  Live &amp; Memes
                  <kbd className="ml-1 rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">
                    L
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={handleFav}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    current.isFavorite
                      ? "bg-rose-500/80 text-white border border-rose-300/50"
                      : "liquid-pill text-white/70 hover:text-white"
                  }`}
                >
                  <Heart size={14} weight={current.isFavorite ? "fill" : "duotone"} />
                  Fav
                  <kbd className="ml-1 rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">
                    F
                  </kbd>
                </button>
              </div>
            </div>

            {/* 1-7 One-Key Vibes */}
            <div>
              <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                Assign Vibe (press 1 to 7)
              </span>
              <div className="grid grid-cols-2 gap-2">
                {ASSIGNABLE_VIBES.map((v, idx) => (
                  <motion.button
                    key={v.id}
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => assignVibe(v.id)}
                    className="flex items-center justify-between rounded-xl liquid-pill px-3.5 py-2.5 text-xs font-medium text-white/90 hover:bg-white/[0.12] transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <VibeIcon vibe={v.id} size={15} weight="duotone" />
                      {v.label}
                    </span>
                    <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-violet-200 border border-white/10">
                      {idx + 1}
                    </kbd>
                  </motion.button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl liquid-bar p-3 text-[11px] text-white/50">
            Tip: Pressing 1 through 7 saves the vibe and advances immediately.
          </div>
        </div>
      </div>
    </div>
  );
}
