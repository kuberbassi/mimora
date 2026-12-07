import { memo, useEffect, useRef, useState } from "react";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { Check, Copy, FilmStrip, Heart, LinkSimple, MinusCircle, PencilSimple } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { mediaUrl, prepareDragFile } from "../api";
import type { GifItem } from "../types";
import { VIBES } from "../types";
import { FlushableGifImg } from "./FlushableGifImg";
import { VibeIcon } from "./VibeIcon";

interface MediaTileProps {
  item: GifItem;
  selected?: boolean;
  alwaysAnimate?: boolean;
  compact?: boolean;
  onUse: (item: GifItem) => void;
  onCopyLink?: (item: GifItem) => void;
  onToggleFavorite?: (item: GifItem) => void;
  onEdit?: (item: GifItem) => void;
  onRemoveFromCollection?: (item: GifItem) => void;
}

export const MediaTile = memo(function MediaTile({
  item,
  selected = false,
  alwaysAnimate = true,
  compact = false,
  onUse,
  onCopyLink,
  onToggleFavorite,
  onEdit,
  onRemoveFromCollection,
}: MediaTileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [fallbackPoster, setFallbackPoster] = useState(false);

  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const didDragRef = useRef(false);
  const copiedTimerRef = useRef<number | null>(null);

  const triggerCopiedBadge = () => {
    setCopied(true);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 850);
  };

  const isVideo = item.mimeType.startsWith("video/");
  const vibeMeta = VIBES.find((v) => v.id === item.primaryVibe);

  const posterSrc = item.posterPath ? mediaUrl(item.posterPath) : null;
  const previewSrc = item.previewPath ? mediaUrl(item.previewPath) : null;
  const gifSrc = item.gifPath ? mediaUrl(item.gifPath) : null;
  const fallbackRemote = item.shareUrl ?? item.sourceUrl ?? null;
  const rawSrc = item.localPath ? mediaUrl(item.localPath) : fallbackRemote;

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      const vid = videoRef.current;
      if (vid) {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      }
    };
  }, []);

  const handleMouseEnter = () => {
    setHovered(true);
    if (videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  };

  const handleMouseLeave = () => {
    setHovered(false);
    dragOriginRef.current = null;
    if (videoRef.current && !alwaysAnimate && !selected) {
      videoRef.current.pause();
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
    didDragRef.current = false;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const origin = dragOriginRef.current;
    if (!origin || (e.buttons & 1) === 0) {
      dragOriginRef.current = null;
      return;
    }
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (dx * dx + dy * dy >= 64) {
      dragOriginRef.current = null;
      didDragRef.current = true;
      const dragFile = item.gifPath ?? (item.localPath || null);
      const dragIcon = item.posterPath ?? (!isVideo && item.localPath ? item.localPath : "");
      if (dragFile && dragIcon) {
        startDrag({ item: [dragFile], icon: dragIcon, mode: "copy" }).catch(() => {});
      } else if (item.localPath) {
        prepareDragFile(item.id).catch(() => {});
      }
    }
  };

  const handleMouseUp = () => {
    dragOriginRef.current = null;
  };

  const handleClick = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    triggerCopiedBadge();
    onUse(item);
  };

  const shouldAnimate = alwaysAnimate || hovered || selected;
  const primaryImgSrc = shouldAnimate
    ? previewSrc ?? gifSrc ?? (!isVideo ? rawSrc : posterSrc)
    : posterSrc ?? previewSrc ?? (!isVideo ? rawSrc : null);
  const imgSrc = fallbackPoster && posterSrc && primaryImgSrc !== posterSrc
    ? posterSrc
    : primaryImgSrc;

  const showVideoFallback = (!imgSrc || imgFailed) && isVideo;

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !showVideoFallback) return;
    if (shouldAnimate) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [shouldAnimate, showVideoFallback]);

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      className={`group relative w-full overflow-hidden rounded-2xl cursor-pointer liquid-card ${
        compact ? "aspect-square" : "aspect-[4/3]"
      } ${
        selected
          ? "ring-2 ring-violet-400/95 shadow-[0_0_20px_rgba(167,139,250,0.45)]"
          : ""
      }`}
    >
      {imgSrc && !imgFailed ? (
        <FlushableGifImg
          src={imgSrc}
          alt={item.title}
          loading="eager"
          decoding="async"
          onError={() => {
            if (!fallbackPoster && posterSrc && imgSrc !== posterSrc) {
              setFallbackPoster(true);
            } else {
              setImgFailed(true);
            }
          }}
          className="h-full w-full object-cover"
        />
      ) : showVideoFallback ? (
        <video
          ref={videoRef}
          src={rawSrc ?? undefined}
          muted
          loop
          playsInline
          autoPlay={shouldAnimate}
          preload={shouldAnimate ? "auto" : "none"}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-violet-950/60 via-[#120d24] to-[#080612] p-3 text-center">
          <FilmStrip size={22} weight="duotone" className="text-violet-300/55" />
          <span className="line-clamp-2 text-[10px] font-medium text-white/50">
            {item.title}
          </span>
        </div>
      )}

      {/* Corner controls */}
      <div className="pointer-events-none absolute inset-x-2 top-2 z-10 flex items-center justify-between gap-1">
        {vibeMeta && !compact && (
          <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white/90 border border-white/15">
            <VibeIcon vibe={item.primaryVibe} size={11} weight="fill" />
            {vibeMeta.label}
          </span>
        )}
        {item.sourceProvider === "klipy" && !compact && (
          <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 rounded-full bg-black/60 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-violet-200/90 border border-white/15">
            KLIPY
          </span>
        )}
        <div className="ml-auto flex items-center gap-1 pointer-events-auto">
          {onRemoveFromCollection && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.88 }}
              onClick={(e) => {
                e.stopPropagation();
                onRemoveFromCollection(item);
              }}
              aria-label="Remove from pack"
              className="opacity-0 group-hover:opacity-100 transition-opacity rounded-full bg-black/65 p-1.5 text-amber-200 hover:text-white hover:bg-rose-500/80 border border-white/15"
            >
              <MinusCircle size={13} weight="bold" />
            </motion.button>
          )}
          {onCopyLink && item.shareUrl && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.88 }}
              onClick={(e) => {
                e.stopPropagation();
                triggerCopiedBadge();
                onCopyLink(item);
              }}
              aria-label="Copy native GIF link"
              className="opacity-0 group-hover:opacity-100 transition-opacity rounded-full bg-black/65 p-1.5 text-violet-200 hover:text-white hover:bg-violet-600/80 border border-white/15"
            >
              <LinkSimple size={13} weight="bold" />
            </motion.button>
          )}
          {onEdit && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.88 }}
              onClick={(e) => {
                e.stopPropagation();
                onEdit(item);
              }}
              aria-label="Edit reaction"
              className="opacity-0 group-hover:opacity-100 transition-opacity rounded-full bg-black/65 p-1.5 text-white/85 hover:text-white hover:bg-black/85 border border-white/15"
            >
              <PencilSimple size={13} weight="bold" />
            </motion.button>
          )}
          {onToggleFavorite && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.14 }}
              whileTap={{ scale: 0.85 }}
              transition={{ type: "spring", stiffness: 500, damping: 24 }}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(item);
              }}
              aria-label={item.isFavorite ? "Remove favourite" : "Favourite"}
              className={`rounded-full p-1.5 border transition-colors ${
                item.isFavorite
                  ? "bg-rose-500 border-rose-300/60 text-white opacity-100 shadow-[0_0_12px_rgba(244,63,94,0.5)]"
                  : "bg-black/65 border-white/15 text-white/80 hover:text-rose-300 opacity-0 group-hover:opacity-100"
              }`}
            >
              <Heart size={13} weight={item.isFavorite ? "fill" : "bold"} />
            </motion.button>
          )}
        </div>
      </div>

      {/* Hover caption */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-2.5 pt-7 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] font-medium text-white/95">{item.title}</p>
          <span className="shrink-0 rounded-full bg-white/15 p-1 text-white">
            {copied ? (
              <Check size={12} weight="bold" className="text-emerald-300" />
            ) : (
              <Copy size={12} weight="bold" />
            )}
          </span>
        </div>
      </div>

      {copied && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-violet-600/35 backdrop-blur-[2px]">
          <div className="rounded-full bg-black/80 px-3 py-1 text-xs font-semibold text-white border border-white/25 shadow-lg">
            Ready
          </div>
        </div>
      )}
    </div>
  );
});
