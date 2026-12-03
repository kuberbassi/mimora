import { useEffect, useRef, useState } from "react";
import { Check, Copy, Heart, PencilSimple } from "@phosphor-icons/react";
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
  onToggleFavorite?: (item: GifItem) => void;
  onEdit?: (item: GifItem) => void;
}

export function MediaTile({
  item,
  selected = false,
  alwaysAnimate = false,
  compact = false,
  onUse,
  onToggleFavorite,
  onEdit,
}: MediaTileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [copied, setCopied] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);
  const [videoReady, setVideoReady] = useState(false);

  const isVideo = item.mimeType.startsWith("video/");
  const shouldAnimate = alwaysAnimate || hovered || selected;
  const vibeMeta = VIBES.find((v) => v.id === item.primaryVibe);

  const posterSrc = item.posterPath ? mediaUrl(item.posterPath) : null;
  const rawSrc = mediaUrl(item.localPath);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "260px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (shouldAnimate) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
      setVideoReady(false);
    }
  }, [shouldAnimate]);

  const handleClick = () => {
    setCopied(true);
    onUse(item);
    setTimeout(() => setCopied(false), 850);
  };

  // Static poster when idle; full HD local video/GIF overlaid cleanly on hover or select
  const staticImgSrc = posterSrc ?? (!isVideo ? rawSrc : null);
  const mountHdVideo = inView && isVideo && (shouldAnimate || !posterSrc);

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={handleClick}
      className={`group relative w-full overflow-hidden rounded-2xl cursor-pointer liquid-card ${
        compact ? "aspect-square" : "aspect-[4/3]"
      } ${
        selected
          ? "ring-2 ring-violet-400/90 shadow-[0_0_20px_rgba(167,139,250,0.4)]"
          : ""
      }`}
    >
      {!inView ? (
        <div className="h-full w-full bg-white/[0.03]" />
      ) : (
        <>
          {staticImgSrc && (
            <img
              src={staticImgSrc}
              alt={item.title}
              loading="lazy"
              decoding="async"
              onLoad={() => setPosterLoaded(true)}
              className={`h-full w-full object-cover transition-opacity duration-200 ${
                posterLoaded ? "opacity-100" : "opacity-0"
              }`}
            />
          )}

          {mountHdVideo && (
            <video
              ref={videoRef}
              src={rawSrc}
              muted
              loop
              autoPlay={shouldAnimate}
              playsInline
              preload={shouldAnimate ? "auto" : "metadata"}
              onCanPlay={() => setVideoReady(true)}
              onLoadedData={() => setVideoReady(true)}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${
                shouldAnimate && videoReady
                  ? "opacity-100"
                  : !staticImgSrc && videoReady
                    ? "opacity-100"
                    : "opacity-0"
              }`}
            />
          )}

          {!posterLoaded && !videoReady && (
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
          {onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(item);
              }}
              className="opacity-0 group-hover:opacity-100 transition-opacity rounded-full bg-black/65 p-1.5 text-white/85 hover:text-white hover:bg-black/85 border border-white/15"
              title="Edit reaction details"
            >
              <PencilSimple size={13} weight="bold" />
            </button>
          )}
          {onToggleFavorite && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(item);
              }}
              className={`rounded-full p-1.5 border border-white/15 transition-all ${
                item.isFavorite
                  ? "bg-rose-500/85 text-white opacity-100"
                  : "bg-black/65 text-white/80 hover:text-white opacity-0 group-hover:opacity-100"
              }`}
              title={item.isFavorite ? "Remove favourite" : "Favourite"}
            >
              <Heart size={13} weight={item.isFavorite ? "fill" : "bold"} />
            </button>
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
