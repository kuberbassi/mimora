import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Trash, WarningCircle, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import type { Collection, GifItem } from "../types";
import { VIBES } from "../types";
import { LiquidSelect } from "./LiquidSelect";
import { LiquidToggle } from "./LiquidToggle";

function GlassModal({
  open,
  maxWidth = "max-w-md",
  onClose,
  children,
}: {
  open: boolean;
  maxWidth?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.94, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className={`liquid-shell w-full ${maxWidth} rounded-3xl p-5 space-y-4`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface EditReactionModalProps {
  item: GifItem | null;
  collections: Collection[];
  defaultCollectionId: string | null;
  onClose: () => void;
  onSave: (patch: {
    id: string;
    title: string;
    universe: string;
    primaryVibe: string;
    tags: string[];
    collectionId: string;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function EditReactionModal({
  item,
  collections,
  defaultCollectionId,
  onClose,
  onSave,
  onDelete,
}: EditReactionModalProps) {
  const [title, setTitle] = useState("");
  const [universe, setUniverse] = useState("live_meme");
  const [vibe, setVibe] = useState("general");
  const [tagsText, setTagsText] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (item) {
      setTitle(item.title);
      setUniverse(item.universe || "live_meme");
      setVibe(item.primaryVibe || "general");
      setTagsText(item.tags.join(", "));
      setCollectionId(defaultCollectionId ?? "");
      setBusy(false);
    }
  }, [item, defaultCollectionId]);

  const cleanTitle = title.trim();

  const submitSave = async () => {
    if (!item || !cleanTitle || busy) return;
    setBusy(true);
    try {
      await onSave({
        id: item.id,
        title: cleanTitle,
        universe,
        primaryVibe: vibe,
        tags: tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        collectionId,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!item || busy) return;
    setBusy(true);
    try {
      await onDelete(item.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassModal open={Boolean(item)} onClose={onClose}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Edit Reaction</h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <div>
        <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">Title</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submitSave();
            }
          }}
          className="h-9 w-full rounded-xl liquid-pill px-3.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-violet-400/50"
        />
      </div>

      <div className="grid grid-cols-2 gap-3.5">
        <div>
          <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
            Category
          </span>
          <LiquidSelect
            value={universe}
            options={[
              { value: "anime_cartoon", label: "Anime & Cartoons" },
              { value: "live_meme", label: "Live & Memes" },
            ]}
            onChange={setUniverse}
          />
        </div>

        <div>
          <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">Vibe</span>
          <LiquidSelect
            value={vibe}
            options={VIBES.map((v) => ({ value: v.id, label: v.label }))}
            onChange={setVibe}
          />
        </div>
      </div>

      {collections.length > 0 && (
        <div>
          <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
            Collection Pack
          </span>
          <LiquidSelect
            value={collectionId}
            options={[
              { value: "", label: "None" },
              ...collections.map((c) => ({ value: c.id, label: c.name })),
            ]}
            onChange={setCollectionId}
          />
        </div>
      )}

      <div>
        <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
          Tags (comma separated)
        </span>
        <input
          value={tagsText}
          onChange={(e) => setTagsText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submitSave();
            }
          }}
          className="h-9 w-full rounded-xl liquid-pill px-3.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-violet-400/50"
        />
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleDelete}
          className="flex items-center gap-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/40 px-3.5 py-1.5 text-xs font-medium text-rose-200 disabled:opacity-50"
        >
          <Trash size={14} weight="duotone" /> Remove
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-full liquid-pill px-4 py-1.5 text-xs font-medium text-white/80 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !cleanTitle}
            onClick={submitSave}
            className="rounded-full liquid-pill-active px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </GlassModal>
  );
}

interface ImportUrlModalProps {
  open: boolean;
  importing: boolean;
  onClose: () => void;
  onImport: (url: string, favorite: boolean) => Promise<boolean>;
}

export function ImportUrlModal({
  open,
  importing,
  onClose,
  onImport,
}: ImportUrlModalProps) {
  const [urlInput, setUrlInput] = useState("");
  const [favorite, setFavorite] = useState(true);

  const submit = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed || importing) return;
    const ok = await onImport(trimmed, favorite);
    if (ok) {
      setUrlInput("");
    }
  };

  return (
    <GlassModal open={open} onClose={onClose}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Import GIF from URL</h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <div>
        <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
          Paste direct GIF, Google Images, Tenor, or KLIPY link
        </span>
        <input
          autoFocus
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder="https://..."
          className="h-10 w-full rounded-xl liquid-pill px-3.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
        />
      </div>

      <LiquidToggle
        checked={favorite}
        onChange={setFavorite}
        label="Star to Favourites"
        description="Adds imported reaction straight to Favourites"
      />

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="rounded-full liquid-pill px-4 py-1.5 text-xs font-medium text-white/80"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={importing || !urlInput.trim()}
          onClick={submit}
          className="rounded-full liquid-pill-active px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {importing ? "Importing..." : "Import"}
        </button>
      </div>
    </GlassModal>
  );
}

export function FactoryResetModal({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <GlassModal open={open} maxWidth="max-w-sm" onClose={onClose}>
      <div className="flex items-center gap-2.5 text-rose-300">
        <WarningCircle size={22} weight="duotone" />
        <h3 className="text-sm font-semibold text-white">Confirm Factory Reset</h3>
      </div>
      <p className="text-xs leading-relaxed text-white/65">
        This clears all Mimora database records, collections, tags, cached thumbnails, and your saved KLIPY API key. Export a ZIP backup first if you want to restore everything later.
      </p>
      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="rounded-full liquid-pill px-4 py-1.5 text-xs font-medium text-white/80"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-full bg-rose-500/85 hover:bg-rose-500 px-4 py-1.5 text-xs font-semibold text-white"
        >
          Reset Everything
        </button>
      </div>
    </GlassModal>
  );
}
