import { useEffect, useState } from "react";
import {
  matchOwnedUrls,
  searchKlipyGifs,
  starKlipyGif,
  toggleFavorite,
} from "../api";
import type { ExternalGifResult } from "../types";

interface UseKlipyDiscoverOptions {
  enabled: boolean;
  query: string;
  debounceMs?: number;
}

/**
 * Shared KLIPY Discover state machine: handles debounced search, pagination,
 * cross-page deduplication, and syncing starred status with local Favourites.
 */
export function useKlipyDiscover({
  enabled,
  query,
  debounceMs = 340,
}: UseKlipyDiscoverOptions) {
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [results, setResults] = useState<ExternalGifResult[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starredMap, setStarredMap] = useState<Record<string, string>>({});

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, debounceMs);
    return () => clearTimeout(t);
  }, [query, debounceMs]);

  useEffect(() => {
    if (!enabled) return;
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
  }, [enabled, debouncedQuery, page]);

  const toggleStar = async (item: ExternalGifResult): Promise<"starred" | "removed"> => {
    const existingGifId = starredMap[item.id];
    if (existingGifId) {
      const isFav = await toggleFavorite(existingGifId);
      if (!isFav) {
        setStarredMap((prev) => {
          const copy = { ...prev };
          delete copy[item.id];
          return copy;
        });
        return "removed";
      }
      return "starred";
    }
    const gifId = await starKlipyGif(item);
    setStarredMap((prev) => ({ ...prev, [item.id]: gifId }));
    return "starred";
  };

  const resetPagination = () => {
    setPage(1);
    setDebouncedQuery("");
  };

  const clearResults = () => {
    setResults([]);
    setPage(1);
    setHasMore(false);
    setError(null);
  };

  return {
    debouncedQuery,
    results,
    hasMore,
    loading,
    loadingMore,
    error,
    setError,
    starredMap,
    loadNextPage: () => setPage((p) => p + 1),
    resetPagination,
    clearResults,
    toggleStar,
  };
}
