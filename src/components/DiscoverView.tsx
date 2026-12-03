import { useEffect, useRef, useState } from "react";
import { Globe, MagnifyingGlass, Star } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { matchOwnedUrls, searchKlipyGifs, starKlipyGif, toggleFavorite } from "../api";
import type { ExternalGifResult } from "../types";

interface DiscoverViewProps {
  onStarred: (msg: string) => void;
  onOpenSettings: () => void;
}

export function DiscoverView({ onStarred, onOpenSettings }: DiscoverViewProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [results, setResults] = useState<ExternalGifResult[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starredMap, setStarredMap] = useState<Record<string, string>>({});

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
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
        setResults((prev) => (page === 1 ? res.results : [...prev, ...res.results]));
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

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading || loadingMore) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setPage((p) => p + 1);
        }
      },
      { rootMargin: "320px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadingMore, results.length]);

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
            placeholder="Search KLIPY GIFs or scroll trending..."
            className="w-full rounded-full liquid-pill py-2 pl-10 pr-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
          />
        </div>

        <span className="rounded-full liquid-bar px-3 py-1 text-[11px] font-medium text-white/65">
          Powered by KLIPY
        </span>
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
            className="rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold text-white hover:bg-white/25"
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
        <div className="flex-1 overflow-y-auto px-1 pt-1 pr-2">
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 content-start pb-6">
            {results.map((item) => {
              const isStarred = Boolean(starredMap[item.id]);
              return (
                <div
                  key={item.id}
                  onClick={() => handleToggleStar(item)}
                  className="group relative aspect-[4/3] overflow-hidden rounded-2xl cursor-pointer liquid-card"
                >
                  <img
                    src={item.previewUrl}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />

                  {/* Interactive Discord-style Star button (no ugly browser title popup) */}
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.15, rotate: isStarred ? 0 : 12 }}
                    whileTap={{ scale: 0.85 }}
                    transition={{ type: "spring", stiffness: 500, damping: 24 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleStar(item);
                    }}
                    aria-label={isStarred ? "Unstar from Favourites" : "Star to Favourites"}
                    className={`absolute top-2 right-2 z-10 rounded-full p-1.5 border backdrop-blur-md transition-colors duration-200 ${
                      isStarred
                        ? "bg-amber-400 border-amber-200/80 text-black opacity-100 shadow-[0_0_16px_rgba(251,191,36,0.55)]"
                        : "bg-black/60 border-white/15 text-amber-300/85 hover:text-amber-300 hover:bg-black/80 hover:border-amber-300/50 hover:shadow-[0_0_12px_rgba(251,191,36,0.3)] opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    <Star size={14} weight={isStarred ? "fill" : "bold"} />
                  </motion.button>

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-2.5 pt-7 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[11px] font-medium text-white/95">
                        {item.title}
                      </p>
                      <span className="shrink-0 text-[10px] font-medium text-amber-300/90">
                        {isStarred ? "Starred" : "Star"}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {hasMore && (
            <div ref={sentinelRef} className="flex justify-center py-4">
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={loadingMore}
                className="rounded-full liquid-pill px-4 py-1.5 text-xs font-medium text-white/75 hover:text-white disabled:opacity-50"
              >
                {loadingMore ? "Loading more from KLIPY..." : "Load more GIFs"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
