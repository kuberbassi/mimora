import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle,
  FilmStrip,
  Heart,
  VideoCamera,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { mediaUrl, setFavorite, updateGifMetadata } from "../api";
import type { GifItem } from "../types";
import { VIBES } from "../types";
import { FlushableGifImg } from "./FlushableGifImg";
import { VibeIcon } from "./VibeIcon";

interface TriageViewProps {
  items: GifItem[];
  onUpdated: (patch?: {
    id: string;
    title: string;
    universe: string;
    primaryVibe: string;
    isFavorite: boolean;
  }) => void;
  onConfirmGeneral: (gifId: string) => void;
  onToast: (msg: string) => void;
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function TriageView({ items, onUpdated, onConfirmGeneral, onToast }: TriageViewProps) {
  const [index, setIndex] = useState(0);
  const [sortedCount, setSortedCount] = useState(0);
  const [titleDraft, setTitleDraft] = useState("");
  const [universeDraft, setUniverseDraft] = useState("live_meme");
  const [vibeDraft, setVibeDraft] = useState("general");
  const [favDraft, setFavDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const safeIndex = items.length > 0 ? Math.min(index, items.length - 1) : 0;
  const current = items[safeIndex] ?? null;

  useEffect(() => {
    if (items.length === 0 && index !== 0) {
      setIndex(0);
    } else if (items.length > 0 && index >= items.length) {
      setIndex(items.length - 1);
    }
  }, [items.length, index]);

  useEffect(() => {
    const vid = videoRef.current;
    return () => {
      if (vid) {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      }
    };
  }, [current?.id]);

  useEffect(() => {
    if (current) {
      setPreviewFailed(false);
      setTitleDraft(current.title);
      setUniverseDraft(current.universe || "live_meme");
      setVibeDraft(current.primaryVibe || "general");
      setFavDraft(current.isFavorite);
    }
  }, [current?.id]);

  const handleConfirm = async () => {
    if (!current || saving) return;
    setSaving(true);
    const targetId = current.id;
    const cleanTitle = titleDraft.trim() || current.title;
    const nextUniverse = universeDraft;
    const nextVibe = vibeDraft;
    const nextFav = favDraft;
    const favChanged = nextFav !== current.isFavorite;
    const tags = current.tags;
    try {
      await Promise.all([
        updateGifMetadata(targetId, cleanTitle, nextUniverse, nextVibe, tags),
        favChanged ? setFavorite(targetId, nextFav) : Promise.resolve(nextFav),
      ]);

      const vibeLabel = VIBES.find((v) => v.id === nextVibe)?.label ?? nextVibe;
      if (nextVibe === "general") {
        onConfirmGeneral(targetId);
      }
      setSortedCount((c) => c + 1);
      onToast(`Saved "${cleanTitle}" as ${vibeLabel}`);
      onUpdated({
        id: targetId,
        title: cleanTitle,
        universe: nextUniverse,
        primaryVibe: nextVibe,
        isFavorite: nextFav,
      });
    } catch (err) {
      onToast(String(err));
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);
      if (isEditable) {
        if (e.key === "Escape") {
          titleInputRef.current?.blur();
        }
        return;
      }

      if (saving) return;

      if (e.key >= "1" && e.key <= "9") {
        e.preventDefault();
        const vibe = VIBES[Number(e.key) - 1];
        if (vibe) setVibeDraft(vibe.id);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIndex((i) => {
          if (items.length <= 1) return 0;
          const clamped = Math.min(i, items.length - 1);
          return (clamped + 1) % items.length;
        });
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIndex((i) => {
          if (items.length <= 1) return 0;
          const clamped = Math.min(i, items.length - 1);
          return (clamped - 1 + items.length) % items.length;
        });
      } else if (e.key.toLowerCase() === "a") {
        e.preventDefault();
        setUniverseDraft("anime_cartoon");
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        setUniverseDraft("live_meme");
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFavDraft((v) => !v);
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      } else if (e.key === "Enter") {
        e.preventDefault();
        handleConfirm();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, items.length, titleDraft, universeDraft, vibeDraft, favDraft, saving]);

  if (!current) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <CheckCircle size={40} weight="duotone" className="mb-3 text-emerald-300" />
        <p className="text-base font-semibold text-white">Triage Queue Clear</p>
        <p className="mt-1 max-w-sm text-xs text-white/50">
          Every reaction in your queue has been reviewed and categorized. Sorted {sortedCount} items this session.
        </p>
      </div>
    );
  }

  const isVideo = current.mimeType.startsWith("video/");
  const rawSrc = mediaUrl(current.localPath || current.previewPath || current.shareUrl || current.sourceUrl || "");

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
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-white/85">1-9</kbd>
          <span>select vibe</span>
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-white/85 ml-2">Enter</kbd>
          <span>confirm</span>
          <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-white/85 ml-2">N</kbd>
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
              {!rawSrc || previewFailed ? (
                <p className="px-6 text-center text-sm text-white/60">Preview unavailable. The original file or link may no longer be accessible.</p>
              ) : isVideo ? (
                <video
                  ref={videoRef}
                  src={rawSrc}
                  autoPlay
                  loop
                  muted
                  playsInline
                  onError={() => setPreviewFailed(true)}
                  className="max-h-full max-w-full rounded-2xl object-contain"
                />
              ) : (
                <FlushableGifImg
                  src={rawSrc}
                  alt={current.title}
                  onError={() => setPreviewFailed(true)}
                  className="max-h-full max-w-full rounded-2xl object-contain"
                />
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-3 flex w-full items-center justify-between gap-2">
            <button
              type="button"
              disabled={items.length <= 1 || saving}
              onClick={() =>
                setIndex((i) => {
                  if (items.length <= 1) return 0;
                  const clamped = Math.min(i, items.length - 1);
                  return (clamped - 1 + items.length) % items.length;
                })
              }
              className="flex items-center gap-1.5 rounded-full liquid-pill px-3.5 py-1.5 text-xs font-medium text-white/80 hover:text-white disabled:opacity-40"
            >
              <ArrowLeft size={13} weight="bold" /> Previous
            </button>
            <span className="text-[11px] font-medium text-white/45 truncate max-w-xs">
              {safeDecode(current.filename)}
            </span>
            <button
              type="button"
              disabled={items.length <= 1 || saving}
              onClick={() =>
                setIndex((i) => {
                  if (items.length <= 1) return 0;
                  const clamped = Math.min(i, items.length - 1);
                  return (clamped + 1) % items.length;
                })
              }
              className="flex items-center gap-1.5 rounded-full liquid-pill px-3.5 py-1.5 text-xs font-medium text-white/80 hover:text-white disabled:opacity-40"
            >
              Skip <ArrowRight size={13} weight="bold" />
            </button>
          </div>
        </div>

        {/* Right: Staged Selection + Explicit Confirm */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 overflow-y-auto rounded-3xl liquid-surface p-5">
          <div className="space-y-4">
            {/* Title */}
            <div>
              <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                Name (press N to edit)
              </span>
              <input
                ref={titleInputRef}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    titleInputRef.current?.blur();
                  }
                }}
                className="h-10 w-full rounded-xl liquid-pill px-3.5 text-xs font-medium text-white focus:outline-none focus:ring-1 focus:ring-violet-400/60"
              />
            </div>

            {/* Category + Favourite */}
            <div>
              <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                Category &amp; Favourite
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setUniverseDraft("anime_cartoon")}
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
                  onClick={() => setUniverseDraft("live_meme")}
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
                  onClick={() => setFavDraft((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    favDraft
                      ? "bg-rose-500/80 text-white border border-rose-300/50"
                      : "liquid-pill text-white/70 hover:text-white"
                  }`}
                >
                  <Heart size={14} weight={favDraft ? "fill" : "duotone"} />
                  Fav
                  <kbd className="ml-1 rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">
                    F
                  </kbd>
                </button>
              </div>
            </div>

            {/* Selectable Moods */}
            <div>
              <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                Choose Mood (press 1-9 or click, then Confirm)
              </span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {VIBES.map((v, idx) => {
                  const selected = vibeDraft === v.id;
                  return (
                    <motion.button
                      key={v.id}
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => setVibeDraft(v.id)}
                      className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                        selected
                          ? "liquid-pill-active text-white"
                          : "liquid-pill text-white/85 hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span className={selected ? "text-white" : v.accentClass}>
                          <VibeIcon vibe={v.id} size={14} weight="duotone" />
                        </span>
                        <span className="truncate">{v.label}</span>
                      </span>
                      {idx < 9 && (
                        <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-violet-200 border border-white/10 shrink-0">
                          {idx + 1}
                        </kbd>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.06]">
            <motion.button
              type="button"
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              disabled={saving}
              onClick={handleConfirm}
              className="flex w-full items-center justify-center gap-2 rounded-full liquid-pill-active py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Check size={15} weight="bold" />
              {saving ? "Saving..." : "Confirm & Next (Enter)"}
            </motion.button>
            <p className="text-center text-[11px] text-white/45">
              Changes are staged until you click Confirm &amp; Next.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
