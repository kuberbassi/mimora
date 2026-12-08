import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FilePlus, LinkSimple, Trash, UploadSimple, WarningCircle, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import type { CustomImportOptions } from "../api";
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
  initialFiles?: string[];
  onClose: () => void;
  onImport: (
    url: string,
    favorite: boolean,
    options?: Omit<CustomImportOptions, "favorite">
  ) => Promise<boolean>;
  onUploadFiles?: (
    filePaths: string[],
    options: CustomImportOptions
  ) => Promise<boolean>;
}

const CUSTOM_UPLOAD_EXTENSIONS = ["gif", "webp", "mp4", "webm", "apng", "png", "jpg", "jpeg"];

export function ImportUrlModal({
  open,
  importing,
  initialFiles,
  onClose,
  onImport,
  onUploadFiles,
}: ImportUrlModalProps) {
  const [mode, setMode] = useState<"url" | "upload">("url");
  const [urlInput, setUrlInput] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [customTitle, setCustomTitle] = useState("");
  const [universe, setUniverse] = useState("");
  const [vibe, setVibe] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [favorite, setFavorite] = useState(true);

  useEffect(() => {
    if (!open) return;
    if (initialFiles && initialFiles.length > 0) {
      setMode("upload");
      setSelectedFiles(initialFiles);
    }
  }, [open, initialFiles]);

  const parsedTags = tagsText
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const pickFiles = async () => {
    try {
      const picked = await openDialog({
        multiple: true,
        filters: [
          {
            name: "GIF, Video & Reaction Images",
            extensions: CUSTOM_UPLOAD_EXTENSIONS,
          },
        ],
      });
      if (Array.isArray(picked) && picked.length > 0) {
        setSelectedFiles((prev) => {
          const next = new Set(prev);
          for (const p of picked) next.add(p);
          return [...next];
        });
      } else if (typeof picked === "string") {
        setSelectedFiles((prev) => (prev.includes(picked) ? prev : [...prev, picked]));
      }
    } catch {
      // Cancelled
    }
  };

  const resetFields = () => {
    setUrlInput("");
    setSelectedFiles([]);
    setCustomTitle("");
    setUniverse("");
    setVibe("");
    setTagsText("");
  };

  const submit = async () => {
    if (importing) return;
    const opts: Omit<CustomImportOptions, "favorite"> = {
      title: customTitle.trim() || undefined,
      universe: universe || undefined,
      primaryVibe: vibe || undefined,
      extraTags: parsedTags.length > 0 ? parsedTags : undefined,
    };

    if (mode === "url") {
      const trimmed = urlInput.trim();
      if (!trimmed) return;
      const ok = await onImport(trimmed, favorite, opts);
      if (ok) resetFields();
    } else {
      if (selectedFiles.length === 0 || !onUploadFiles) return;
      const ok = await onUploadFiles(selectedFiles, { ...opts, favorite });
      if (ok) resetFields();
    }
  };

  const canSubmit =
    mode === "url" ? Boolean(urlInput.trim()) : selectedFiles.length > 0 && Boolean(onUploadFiles);

  return (
    <GlassModal open={open} maxWidth="max-w-lg" onClose={onClose}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Import or Upload Reaction</h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-full p-1 liquid-bar">
        <button
          type="button"
          onClick={() => setMode("url")}
          className={`flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
            mode === "url" ? "liquid-pill-active text-white" : "text-white/60 hover:text-white"
          }`}
        >
          <LinkSimple size={14} weight="duotone" />
          From Link
        </button>
        <button
          type="button"
          onClick={() => setMode("upload")}
          className={`flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
            mode === "upload" ? "liquid-pill-active text-white" : "text-white/60 hover:text-white"
          }`}
        >
          <UploadSimple size={16} weight="regular" className="shrink-0" />
          Upload Custom
        </button>
      </div>

      {mode === "url" ? (
        <div>
          <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
            Direct GIF, WebP, MP4, Google Images, Tenor, or KLIPY link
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
      ) : (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={pickFiles}
            className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-violet-300/30 bg-white/[0.03] px-4 py-5 text-center transition-colors hover:border-violet-300/60 hover:bg-white/[0.06]"
          >
            <FilePlus size={24} weight="duotone" className="text-violet-300" />
            <span className="text-xs font-medium text-white">
              Choose custom GIF, WebP, MP4, WebM, PNG, or JPG files
            </span>
            <span className="text-[11px] text-white/45">
              Or drop files anywhere on Mimora. Files copy into your vault &amp; format automatically.
            </span>
          </button>

          {selectedFiles.length > 0 && (
            <div className="max-h-28 space-y-1 overflow-y-auto rounded-xl bg-black/25 p-2">
              {selectedFiles.map((file) => {
                const label = file.split(/[\\/]/).pop() || file;
                return (
                  <div
                    key={file}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.05] px-2.5 py-1 text-[11px] text-white/85"
                  >
                    <span className="truncate">{label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedFiles((prev) => prev.filter((item) => item !== file))
                      }
                      className="text-white/45 hover:text-rose-300"
                    >
                      <X size={12} weight="bold" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Formatting & Auto-Tagging Overrides */}
      <div className="space-y-3 rounded-2xl bg-white/[0.03] p-3 border border-white/[0.06]">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <span className="mb-1.5 block px-0.5 text-[11px] font-medium text-white/60">
              {mode === "upload" && selectedFiles.length > 1
                ? "Title (auto per file)"
                : "Title (optional)"}
            </span>
            <input
              disabled={mode === "upload" && selectedFiles.length > 1}
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Auto-format from filename"
              className="h-9 w-full rounded-xl liquid-pill px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-1 focus:ring-violet-400/50 disabled:opacity-45"
            />
          </div>
          <div>
            <span className="mb-1.5 block px-0.5 text-[11px] font-medium text-white/60">
              Extra Tags (comma separated)
            </span>
            <input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="custom, reaction, edit"
              className="h-9 w-full rounded-xl liquid-pill px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <span className="mb-1.5 block px-0.5 text-[11px] font-medium text-white/60">
              Category
            </span>
            <LiquidSelect
              value={universe}
              options={[
                { value: "", label: "Auto-detect" },
                { value: "anime_cartoon", label: "Anime & Cartoons" },
                { value: "live_meme", label: "Live & Memes" },
              ]}
              onChange={setUniverse}
            />
          </div>
          <div>
            <span className="mb-1.5 block px-0.5 text-[11px] font-medium text-white/60">
              Mood
            </span>
            <LiquidSelect
              value={vibe}
              options={[
                { value: "", label: "Auto-detect" },
                ...VIBES.map((v) => ({ value: v.id, label: v.label })),
              ]}
              onChange={setVibe}
            />
          </div>
        </div>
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
          disabled={importing || !canSubmit}
          onClick={submit}
          className="rounded-full liquid-pill-active px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {importing
            ? "Importing..."
            : mode === "upload"
              ? `Upload${selectedFiles.length > 0 ? ` (${selectedFiles.length})` : ""}`
              : "Import"}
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
        This clears all Mimora database records, collections, tags, and cached thumbnails. Export a ZIP backup first if you want to restore everything later.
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
