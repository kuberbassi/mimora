import { useEffect, useState } from "react";
import { Check, DownloadSimple, Globe, MagnifyingGlass } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { saveExternalGif, searchExternalGifs } from "../api";
import type { ExternalGifResult } from "../types";

interface DiscoverViewProps {
  onSaved: () => void;
  onOpenSettings: () => void;
}

export function DiscoverView({ onSaved, onOpenSettings }: DiscoverViewProps) {
  const [provider, setProvider] = useState<"klipy" | "giphy">("klipy");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ExternalGifResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await searchExternalGifs(provider, query);
        setResults(res);
      } catch (e) {
        setError(String(e));
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 420);

    return () => clearTimeout(timer);
  }, [provider, query]);

  const handleSave = async (item: ExternalGifResult) => {
    try {
      await saveExternalGif(item);
      setSavedIds((prev) => new Set(prev).add(item.id));
      onSaved();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-full p-1 liquid-bar">
          {(["klipy", "giphy"] as const).map((p) => {
            const active = provider === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => setProvider(p)}
                className={`relative rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                  active ? "text-white" : "text-white/60 hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="discover-provider-pill"
                    transition={{ type: "spring", stiffness: 450, damping: 30 }}
                    className="absolute inset-0 rounded-full liquid-pill-active"
                  />
                )}
                <span className="relative z-10">
                  {p === "klipy" ? "KLIPY (Free)" : "GIPHY (Free Beta)"}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative flex-1 max-w-md">
          <MagnifyingGlass
            size={15}
            weight="bold"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-violet-300"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${provider.toUpperCase()} or browse trending...`}
            className="w-full rounded-full liquid-pill py-2 pl-10 pr-4 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
          />
        </div>
      </div>

      {error && (
        <div className="liquid-surface flex items-center justify-between rounded-2xl p-4 text-sm text-amber-200 border border-amber-400/20">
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
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 content-start">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-[4/3] animate-pulse rounded-2xl bg-white/5" />
          ))}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto pr-1">
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 content-start pb-6">
            {results.map((item) => {
              const isSaved = savedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className="group relative aspect-[4/3] overflow-hidden rounded-2xl liquid-card"
                >
                  <img
                    src={item.previewUrl}
                    alt={item.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-2.5 pt-8 opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="truncate text-[11px] font-medium text-white">
                      {item.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSave(item)}
                      className={`shrink-0 flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        isSaved
                          ? "bg-emerald-500/80 text-white"
                          : "bg-violet-500/85 hover:bg-violet-500 text-white"
                      }`}
                    >
                      {isSaved ? (
                        <>
                          <Check size={12} weight="bold" /> Saved
                        </>
                      ) : (
                        <>
                          <DownloadSimple size={12} weight="bold" /> Save
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
