import { useEffect, useRef, useState } from "react";
import { Check, Copy, Globe, MagnifyingGlass, Star } from "@phosphor-icons/react";
import { motion } from "motion/react";
import {
  matchOwnedUrls,
  searchKlipyGifs,
  starKlipyGif,
  toggleFavorite,
  useKlipyGif,
} from "../api";
import type { ExternalGifResult } from "../types";
import { VirtualMediaGrid } from "./VirtualMediaGrid";

interface DiscoverViewProps {
  onStarred: (msg: string) => void;
  onToast: (msg: string) => void;
  onOpenSettings: () => void;
}

export function DiscoverView({ onStarred, onToast, onOpenSettings }: DiscoverViewProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [results, setResults] = useState<ExternalGifResult[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starredMap, setStarredMap] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }, 360);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (page === 1) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);
      try {
        const res = await searchKlipyGifs(debouncedQuery, page);
        if (cancelled) return;
        setResults((prev) => {
          if (page === 1) return res.results;
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...res.results.filter((r) => !seen.has(r.id))];
        });
        setHasMore(res.hasMore);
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
          setError(String(e));
          if (page === 1) setResults([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, page]);

  const handleUseDirect = async (item: ExternalGifResult) => {
    try {
      const mode = await useKlipyGif(item, false);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 850);
      onToast(
        mode === "link"
          ? `Copied KLIPY GIF URL for "${item.title}"`
          : mode === "mp4"
            ? `Copied MP4 loop for "${item.title}"`
            : `Copied GIF file for "${item.title}"`
      );
    } catch (e) {
      onToast(String(e));
    }
  };

  const handleToggleStar = async (item: ExternalGifResult) => {
    try {
      const existingGifId = starredMap[item.id];
      if (existingGifId) {
        const isFav = await toggleFavorite(existingGifId);
        if (!isFav) {
          setStarredMap((prev) => {
            const copy = { ...prev };
            delete copy[item.id];
            return copy;
          });
          onStarred("Removed from Favourites");
        }
        return;
      }
      const gifId = await starKlipyGif(item);
      setStarredMap((prev) => ({ ...prev, [item.id]: gifId }));
      onStarred(`Starred "${item.title}" to Favourites`);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="flex h-full flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="relative flex-1 max-w-lg">
          <MagnifyingGlass
            size={15}
            weight="bold"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-violet-300"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search KLIPY"
            className="w-full rounded-full liquid-pill py-2 pl-10 pr-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-white/45">
            Click to copy • Star to save
          </span>
          <span className="rounded-full liquid-bar px-3 py-1 text-[11px] font-medium text-white/70">
            Powered by KLIPY
          </span>
        </div>
      </div>

      {error && (
        <div className="liquid-surface flex items-center justify-between rounded-2xl p-4 text-sm text-amber-200 border border-amber-400/20 shrink-0">
          <div className="flex items-center gap-2.5">
            <Globe size={18} weight="duotone" className="shrink-0 text-amber-300" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-full liquid-pill px-3.5 py-1 text-xs font-semibold text-white"
          >
            Open Settings
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 content-start">
          {Array.from({ length: 15 }).map((_, i) => (
            <div key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-white/5" />
          ))}
        </div>
      ) : (
        <VirtualMediaGrid
          items={results}
          variant="main"
          scrollContainerRef={scrollContainerRef}
          hasMore={hasMore && !loading && !loadingMore}
          onEndReached={() => setPage((p) => p + 1)}
          getKey={(item, idx) => `${item.id}-${idx}`}
          renderItem={(item) => {
            const isStarred = Boolean(starredMap[item.id]);
            const isCopied = copiedId === item.id;
            return (
              <div
                onClick={() => handleUseDirect(item)}
                className="group relative aspect-[4/3] overflow-hidden rounded-2xl cursor-pointer liquid-card"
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
                  whileHover={{ scale: 1.15, rotate: isStarred ? 0 : 12 }}
                  whileTap={{ scale: 0.85 }}
                  transition={{ type: "spring", stiffness: 520, damping: 22 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleStar(item);
                  }}
                  aria-label={isStarred ? "Remove from Favourites" : "Star to Favourites"}
                  className={`absolute top-2 right-2 z-10 rounded-full p-1.5 border backdrop-blur-md transition-all duration-200 ${
                    isStarred
                      ? "bg-amber-400 border-amber-200/80 text-black opacity-100 shadow-[0_0_16px_rgba(251,191,36,0.55)]"
                      : "bg-black/60 border-white/15 text-amber-300/85 hover:text-amber-300 hover:bg-black/80 hover:border-amber-300/50 hover:shadow-[0_0_12px_rgba(251,191,36,0.3)] opacity-0 group-hover:opacity-100"
                  }`}
                >
                  <Star size={14} weight={isStarred ? "fill" : "bold"} />
                </motion.button>

                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-2.5 pt-7 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[11px] font-medium text-white/95">
                      {item.title}
                    </p>
                    <span className="shrink-0 rounded-full bg-white/15 p-1 text-white">
                      {isCopied ? (
                        <Check size={12} weight="bold" className="text-emerald-300" />
                      ) : (
                        <Copy size={12} weight="bold" />
                      )}
                    </span>
                  </div>
                </div>

                {isCopied && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-violet-600/35 backdrop-blur-[2px]">
                    <div className="rounded-full bg-black/80 px-3 py-1 text-xs font-semibold text-white border border-white/25 shadow-lg">
                      Ready
                    </div>
                  </div>
                )}
              </div>
            );
          }}
          footer={
            loadingMore ? (
              <div className="flex h-10 items-center justify-center">
                <span className="text-[11px] font-medium text-white/45">Loading more...</span>
              </div>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
