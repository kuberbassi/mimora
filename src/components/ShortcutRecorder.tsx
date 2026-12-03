import { useEffect, useRef, useState } from "react";
import { CheckCircle, Keyboard, XCircle } from "@phosphor-icons/react";
import { motion } from "motion/react";

interface ShortcutRecorderProps {
  value: string;
  onConfirm: (nextShortcut: string) => void;
}

export function formatShortcutTokens(tauriShortcut: string): string[] {
  return tauriShortcut
    .split("+")
    .map((part) => {
      const p = part.trim();
      if (p === "CommandOrControl" || p === "Control" || p === "Ctrl") return "Ctrl";
      if (p === "Super" || p === "Meta" || p === "Command") return "Win";
      return p;
    })
    .filter(Boolean);
}

function keyEventToTauri(e: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("CommandOrControl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Super");

  const ignoreOnlyMods = ["Control", "Shift", "Alt", "Meta", "OS"];
  if (ignoreOnlyMods.includes(e.key) || mods.length === 0) {
    return null;
  }

  let key = e.key;
  if (key === " ") key = "Space";
  else if (key.length === 1) key = key.toUpperCase();
  else if (key.startsWith("Arrow")) key = key.replace("Arrow", "");

  return [...mods, key].join("+");
}

export function ShortcutRecorder({ value, onConfirm }: ShortcutRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [draft, setDraft] = useState(value);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setDraft(value);
        setRecording(false);
        return;
      }
      const combo = keyEventToTauri(e);
      if (combo) {
        setDraft(combo);
      }
    };
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setDraft(value);
        setRecording(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("mousedown", onDocClick);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [recording, value]);

  const tokens = formatShortcutTokens(recording ? draft : value);

  const handleConfirm = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRecording(false);
    if (draft && draft !== value) {
      onConfirm(draft);
    }
  };

  const handleCancel = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDraft(value);
    setRecording(false);
  };

  return (
    <div
      ref={rootRef}
      onClick={() => {
        if (!recording) {
          setDraft(value);
          setRecording(true);
        }
      }}
      className={`flex h-10 w-full items-center justify-between gap-2 rounded-xl px-3.5 transition-all ${
        recording
          ? "liquid-pill-active ring-1 ring-violet-300/70 cursor-default"
          : "liquid-pill cursor-pointer hover:bg-white/[0.08]"
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Keyboard
          size={15}
          weight="duotone"
          className={recording ? "text-violet-200 animate-pulse" : "text-violet-300"}
        />

        {recording && draft === value ? (
          <span className="truncate text-xs font-medium text-violet-100">
            Press key combination...
          </span>
        ) : (
          <div className="flex items-center gap-1">
            {tokens.map((t, idx) => (
              <span key={`${t}-${idx}`} className="flex items-center gap-1">
                <kbd className="rounded-md bg-white/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] border border-white/15">
                  {t}
                </kbd>
                {idx < tokens.length - 1 && (
                  <span className="text-[10px] text-white/40">+</span>
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      {recording ? (
        <div className="flex items-center gap-1 shrink-0">
          <motion.button
            type="button"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={handleConfirm}
            aria-label="Confirm shortcut"
            className="rounded-full p-0.5 text-emerald-300 hover:text-emerald-200"
          >
            <CheckCircle size={19} weight="fill" />
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            onClick={handleCancel}
            aria-label="Cancel shortcut recording"
            className="rounded-full p-0.5 text-white/50 hover:text-white"
          >
            <XCircle size={19} weight="fill" />
          </motion.button>
        </div>
      ) : (
        <span className="text-[11px] font-medium text-white/45 shrink-0">Edit</span>
      )}
    </div>
  );
}
