import { useEffect, useRef, useState } from "react";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { Check, Copy, Heart, LinkSimple, MinusCircle, PencilSimple } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { mediaUrl } from "../api";
import type { GifItem } from "../types";
import { VIBES } from "../types";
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

export function MediaTile({
  item,
  selected = false,
  alwaysAnimate = false,
  compact = false,
  onUse,
  onCopyLink,
  onToggleFavorite,
  onEdit,
  onRemoveFromCollection,
}: MediaTileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [videoReady, setVideoReady] = useState(false);

  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const didDragRef = useRef(false);

  const isVideo = item.mimeType.startsWith("video/");
  const isInteracting = hovered || selected;
  const vibeMeta = VIBES.find((v) => v.id === item.primaryVibe);

  const posterSrc = item.posterPath ? mediaUrl(item.posterPath) : null;
  const previewSrc = item.previewPath ? mediaUrl(item.previewPath) : null;
  const rawSrc = mediaUrl(item.localPath);

  // Live viewport tracking: animate lightweight WebP/GIF when visible, pause when scrolled off-screen
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: "120px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (selected && containerRef.current) {
      containerRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [selected]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isInteracting || (alwaysAnimate && inView)) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
      setVideoReady(false);
    }
  }, [isInteracting, alwaysAnimate, inView]);

  useEffect(() => {
    return () => {
      const vid = videoRef.current;
      if (vid) {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      }
    };
  }, []);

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
      const dragFile = item.gifPath ?? item.localPath;
      const dragIcon = item.posterPath ?? (!isVideo ? item.localPath : "");
      if (dragIcon) {
        startDrag({ item: [dragFile], icon: dragIcon, mode: "copy" }).catch(() => {});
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
    setCopied(true);
    onUse(item);
    setTimeout(() => setCopied(false), 850);
  };

  // Visible tiles play smooth animated WebP (AAAA1) or native GIF just like Discover; off-screen revert to poster
  const activeImgSrc = inView
    ? previewSrc ?? posterSrc ?? (!isVideo ? rawSrc : null)
    : posterSrc ?? (!isVideo ? rawSrc : null);

  // Hover or selection plays crisp 720p+ local HD video overlay
  const mountHdVideo =
    inView && isVideo && (isInteracting || (alwaysAnimate && !previewSrc) || !activeImgSrc);

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        dragOriginRef.current = null;
      }}
      onClick={handleClick}
      className={`group relative w-full overflow-hidden rounded-2xl cursor-pointer liquid-card ${
        compact ? "aspect-square" : "aspect-[4/3]"
      } ${
        selected
          ? "ring-2 ring-violet-400/95 shadow-[0_0_20px_rgba(167,139,250,0.45)]"
          : ""
      }`}
    >
      {!inView && !posterSrc ? (
        <div className="h-full w-full bg-white/[0.03]" />
      ) : (
        <>
          {activeImgSrc && (
            <img
              src={activeImgSrc}
              alt={item.title}
              loading="lazy"
              decoding="async"
              onLoad={() => setImgLoaded(true)}
              className={`h-full w-full object-cover transition-opacity duration-200 ${
                imgLoaded ? "opacity-100" : "opacity-0"
              }`}
            />
          )}

          {mountHdVideo && (
            <video
              ref={videoRef}
              src={rawSrc}
              muted
              loop
              autoPlay={isInteracting || alwaysAnimate}
              playsInline
              preload={isInteracting ? "auto" : "metadata"}
              onCanPlay={() => setVideoReady(true)}
              onLoadedData={() => setVideoReady(true)}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${
                (isInteracting || !activeImgSrc) && videoReady ? "opacity-100" : "opacity-0"
              }`}
            />
          )}

          {!imgLoaded && !videoReady && (
            <div className="absolute inset-0 animate-pulse bg-white/[0.04]" />
          )}
        </>
      )}

      {/* Corner controls */}
      <div className="pointer-events-none absolute inset-x-2 top-2 z-10 flex items-center justify-between gap-1">
        {vibeMeta && !compact && (
          <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white/90 border border-white/15">
            <VibeIcon vibe={item.primaryVibe} size={11} weight="fill" />
            {vibeMeta.label}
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
                setCopied(true);
                onCopyLink(item);
                setTimeout(() => setCopied(false), 850);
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
}
