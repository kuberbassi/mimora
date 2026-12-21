import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  matchOwnedUrls,
  searchKlipyGifs,
  setFavorite,
  starKlipyGif,
} from "../api";
import type { ExternalGifResult } from "../types";

interface UseKlipyDiscoverOptions {
  enabled: boolean;
  query: string;
  debounceMs?: number;
  onSyncError?: (msg: string) => void;
  onSyncComplete?: (added: boolean) => void;
}

/**
 * Shared KLIPY Discover state machine: handles debounced search, pagination,
 * cross-page deduplication, and 0ms optimistic star toggles serialized cleanly
 * against background download/SQLite persistence.
 */
export function useKlipyDiscover({
  enabled,
  query,
  debounceMs = 340,
  onSyncError,
  onSyncComplete,
}: UseKlipyDiscoverOptions) {
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [results, setResults] = useState<ExternalGifResult[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starredMap, setStarredMap] = useState<Record<string, string>>({});
  const [optimisticStarred, setOptimisticStarred] = useState<Record<string, boolean>>({});

  const starredMapRef = useRef(starredMap);
  starredMapRef.current = starredMap;
  const knownGifIdRef = useRef<Record<string, string>>({});
  const desiredRef = useRef<Record<string, boolean>>({});
  const queueRef = useRef<Map<string, Promise<void>>>(new Map());
  const onSyncErrorRef = useRef(onSyncError);
  onSyncErrorRef.current = onSyncError;
  const onSyncCompleteRef = useRef(onSyncComplete);
  onSyncCompleteRef.current = onSyncComplete;
  const debouncedQueryRef = useRef(query);
  const resultsRef = useRef<ExternalGifResult[]>([]);
  const fetchingRef = useRef(false);
  const hasMoreRef = useRef(hasMore);
  hasMoreRef.current = hasMore;
  const requestSeqRef = useRef(0);
  const matchSeqRef = useRef(0);

  useEffect(() => {
    if (query === debouncedQueryRef.current) return;
    const t = setTimeout(() => {
      debouncedQueryRef.current = query;
      fetchingRef.current = true;
      hasMoreRef.current = false;
      setHasMore(false);
      setDebouncedQuery(query);
      setPage(1);
    }, debounceMs);
    return () => clearTimeout(t);
  }, [query, debounceMs]);

  useEffect(() => {
    if (!enabled) return;
    const seq = ++requestSeqRef.current;
    let cancelled = false;
    fetchingRef.current = true;
    (async () => {
      if (page === 1) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);
      try {
        const res = await searchKlipyGifs(debouncedQuery, page);
        if (cancelled || seq !== requestSeqRef.current) return;
        let nextHasMore = res.hasMore && res.results.length > 0;
        if (page === 1) {
          resultsRef.current = res.results;
          setResults(res.results);
        } else {
          const seen = new Set(resultsRef.current.map((r) => r.id));
          const added = res.results.filter((r) => !seen.has(r.id));
          const nextList = added.length > 0 ? [...resultsRef.current, ...added] : resultsRef.current;
          resultsRef.current = nextList;
          setResults(nextList);
          if (added.length === 0) {
            nextHasMore = false;
          }
        }
        hasMoreRef.current = nextHasMore;
        setHasMore(nextHasMore);
      } catch (e) {
        if (!cancelled && seq === requestSeqRef.current) {
          setError(String(e));
          if (page === 1) setResults([]);
        }
      } finally {
        if (!cancelled && seq === requestSeqRef.current) {
          fetchingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, debouncedQuery, page]);

  useEffect(() => {
    if (!enabled || results.length === 0) return;
    let cancelled = false;
    const refreshMatches = async () => {
      const seq = ++matchSeqRef.current;
      try {
        const matches = await matchOwnedUrls(results.map((item) => item.downloadUrl));
        if (cancelled || seq !== matchSeqRef.current) return;
        setStarredMap((prev) => {
          const next = { ...prev };
          for (const item of results) {
            if (queueRef.current.has(item.id)) continue;
            const matchedId = matches[item.downloadUrl];
            if (matchedId) {
              next[item.id] = matchedId;
              knownGifIdRef.current[item.id] = matchedId;
            } else {
              delete next[item.id];
              delete knownGifIdRef.current[item.id];
            }
          }
          return next;
        });
      } catch {
        // A failed match leaves the last known favourite state intact.
      }
    };
    void refreshMatches();
    const unlisten = listen("library-changed", refreshMatches);
    return () => {
      cancelled = true;
      unlisten.then((fn) => fn()).catch(() => {});
    };
  }, [enabled, results]);

  const isItemStarred = useCallback(
    (id: string): boolean => {
      if (id in optimisticStarred) return optimisticStarred[id];
      return Boolean(starredMap[id]);
    },
    [optimisticStarred, starredMap]
  );

  const toggleStar = useCallback(
    (item: ExternalGifResult): "starred" | "removed" => {
      const current = desiredRef.current[item.id] ?? Boolean(starredMapRef.current[item.id]);
      const nextDesired = !current;
      ++matchSeqRef.current;
      desiredRef.current[item.id] = nextDesired;
      setOptimisticStarred((prev) => ({ ...prev, [item.id]: nextDesired }));

      const prevQueue = queueRef.current.get(item.id) ?? Promise.resolve();
      let tracked!: Promise<void>;
      const nextQueue = prevQueue
        .catch(() => {})
        .then(async () => {
          const target = desiredRef.current[item.id];
          if (target === undefined) return;
          const knownId = knownGifIdRef.current[item.id] ?? starredMapRef.current[item.id];
          if (target) {
            if (knownId) {
              await setFavorite(knownId, true);
              setStarredMap((prev) => ({ ...prev, [item.id]: knownId }));
            } else {
              const gifId = await starKlipyGif(item);
              knownGifIdRef.current[item.id] = gifId;
              const stillWanted = desiredRef.current[item.id] !== false;
              if (stillWanted) {
                setStarredMap((prev) => ({ ...prev, [item.id]: gifId }));
              } else {
                await setFavorite(gifId, false);
              }
            }
            onSyncCompleteRef.current?.(desiredRef.current[item.id] !== false);
          } else if (knownId) {
            await setFavorite(knownId, false);
            setStarredMap((prev) => {
              if (!(item.id in prev)) return prev;
              const copy = { ...prev };
              delete copy[item.id];
              return copy;
            });
            onSyncCompleteRef.current?.(false);
          }
        })
        .catch((err) => {
          if (queueRef.current.get(item.id) === tracked) {
            delete desiredRef.current[item.id];
            setOptimisticStarred((prev) => {
              if (!(item.id in prev)) return prev;
              const copy = { ...prev };
              delete copy[item.id];
              return copy;
            });
          }
          onSyncErrorRef.current?.(String(err));
        });

      tracked = nextQueue.finally(() => {
        if (queueRef.current.get(item.id) === tracked) {
          queueRef.current.delete(item.id);
          setOptimisticStarred((prev) => {
            if (!(item.id in prev)) return prev;
            const copy = { ...prev };
            delete copy[item.id];
            return copy;
          });
          delete desiredRef.current[item.id];
        }
      });
      queueRef.current.set(item.id, tracked);

      return nextDesired ? "starred" : "removed";
    },
    []
  );

  const loadNextPage = useCallback(() => {
    if (fetchingRef.current || !hasMoreRef.current) return;
    fetchingRef.current = true;
    setPage((p) => p + 1);
  }, []);

  const resetPagination = useCallback(() => {
    fetchingRef.current = false;
    hasMoreRef.current = false;
    debouncedQueryRef.current = "";
    setPage(1);
    setDebouncedQuery("");
  }, []);

  const clearResults = useCallback(() => {
    fetchingRef.current = false;
    hasMoreRef.current = false;
    resultsRef.current = [];
    setResults([]);
    setPage(1);
    setHasMore(false);
    setError(null);
  }, []);

  return {
    debouncedQuery,
    results,
    hasMore,
    loading,
    loadingMore,
    error,
    setError,
    starredMap,
    isItemStarred,
    loadNextPage,
    resetPagination,
    clearResults,
    toggleStar,
  };
}
