import { useRef, useState } from "react";
import { PencilSimple, Plus, Trash } from "@phosphor-icons/react";
import { motion } from "motion/react";
import type { Collection } from "../types";

interface CollectionsBarProps {
  collections: Collection[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: (name: string) => Promise<void>;
  onRename: (col: Collection, nextName: string) => Promise<void>;
  onDelete: (col: Collection) => Promise<void>;
}

export function CollectionsBar({
  collections,
  selectedId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: CollectionsBarProps) {
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      inputRef.current?.focus();
    }
    await onCreate(trimmed);
    if (trimmed) setNewName("");
  };

  const commitRename = async (col: Collection) => {
    const next = renameValue.trim();
    setRenamingId(null);
    if (next && next !== col.name) {
      await onRename(col, next);
    }
  };

  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-2 shrink-0">
      {collections.map((c) => {
        const active = selectedId === c.id;
        return (
          <div key={c.id} className="flex items-center gap-1">
            {renamingId === c.id ? (
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={() => commitRename(c)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename(c);
                  if (e.key === "Escape") setRenamingId(null);
                }}
                className="rounded-full liquid-pill px-3 py-1 text-xs text-white focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => onSelect(c.id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active ? "liquid-pill-active text-white" : "liquid-pill text-white/70 hover:text-white"
                }`}
              >
                <span>
                  {c.name} ({c.itemCount})
                </span>
              </button>
            )}
            {active && renamingId !== c.id && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingId(c.id);
                    setRenameValue(c.name);
                  }}
                  className="rounded-full p-1 text-white/50 hover:bg-white/10 hover:text-white"
                >
                  <PencilSimple size={12} weight="bold" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(c)}
                  className="rounded-full p-1 text-rose-300/60 hover:bg-rose-500/20 hover:text-rose-200"
                >
                  <Trash size={12} weight="bold" />
                </button>
              </>
            )}
          </div>
        );
      })}

      <div className="flex items-center gap-1.5 ml-auto">
        <input
          ref={inputRef}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleCreate();
          }}
          placeholder="New collection pack..."
          className="rounded-full liquid-pill px-3.5 py-1.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
        />
        <motion.button
          type="button"
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.94 }}
          onClick={handleCreate}
          className="flex items-center gap-1 rounded-full liquid-pill-active px-3 py-1.5 text-xs font-semibold text-white"
        >
          <Plus size={14} weight="bold" />
          Create
        </motion.button>
      </div>
    </div>
  );
}
