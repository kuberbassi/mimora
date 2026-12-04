import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaretDown, Check, SquaresFour, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { VIBES, VibeId } from "../types";
import { VibeIcon } from "./VibeIcon";

interface MoodFilterBarProps {
  value: VibeId;
  onChange: (vibe: VibeId) => void;
  variant?: "compact";
  layoutId?: string;
  countForVibe?: (id: Exclude<VibeId, "all">) => number;
}

const PINNED_QUICK_IDS: Exclude<VibeId, "all">[] = [
  "laugh",
  "fun",
  "hype",
  "rage",
  "tired",
  "serious",
];

const POPOVER_SPRING = {
  type: "spring" as const,
  stiffness: 540,
  damping: 34,
  mass: 0.75,
};

/**
 * Compact, zero-scrollbar mood filter bar with a fluid body-portaled 3-column grid popover
 * and quick pinned mood chips.
 */
export function MoodFilterBar({
  value,
  onChange,
  layoutId = "mood-pill",
  countForVibe,
}: MoodFilterBarProps) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const menuWidth = countForVibe ? 404 : 356;

  const computeMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return { top: 0, left: 0 };
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth || 800;
    const vh = window.innerHeight || 600;
    const maxLeft = Math.max(12, vw - menuWidth - 12);
    const estHeight = 250;
    const maxTop = Math.max(12, vh - estHeight - 12);
    return {
      top: Math.min(Math.max(12, rect.bottom + 6), maxTop),
      left: Math.min(Math.max(12, rect.left), maxLeft),
    };
  }, [menuWidth]);

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setMenuPos(computeMenuPosition());
      }
      return next;
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    setMenuPos(computeMenuPosition());
  }, [open, computeMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onBlur = () => setOpen(false);
    const onResize = () => setMenuPos(computeMenuPosition());

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onResize);
    };
  }, [open, computeMenuPosition]);

  const activeMeta = value === "all" ? null : VIBES.find((v) => v.id === value) ?? null;
  const quickMoods = PINNED_QUICK_IDS.map((id) => VIBES.find((v) => v.id === id)!).filter(Boolean);

  const selectMood = (next: VibeId) => {
    onChange(next);
    setOpen(false);
  };

  const popoverNode = (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          role="listbox"
          aria-label="All moods"
          initial={{ opacity: 0, y: -4, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.96 }}
          transition={POPOVER_SPRING}
          style={{
            position: "fixed",
            top: menuPos.top,
            left: menuPos.left,
            width: menuWidth,
            maxWidth: "calc(100vw - 24px)",
            zIndex: 999,
            transformOrigin: "top left",
            willChange: "transform, opacity",
          }}
          className="liquid-popover select-none text-white rounded-2xl p-2 shadow-2xl"
        >
          <div className="mb-1.5 flex items-center justify-between px-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/45">
            <span>Choose Mood</span>
            {value !== "all" && (
              <button
                type="button"
                onClick={() => selectMood("all")}
                className="text-violet-300 transition-colors hover:text-white"
              >
                Reset
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => selectMood("all")}
              className={`flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                value === "all"
                  ? "liquid-pill-active text-white"
                  : "text-white/75 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <SquaresFour size={12} weight="duotone" className="text-violet-200 shrink-0" />
                <span className="truncate">All Moods</span>
              </span>
              {value === "all" && <Check size={11} weight="bold" className="shrink-0" />}
            </button>
            {VIBES.map((v) => {
              const isSelected = value === v.id;
              const cnt = countForVibe ? countForVibe(v.id) : undefined;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => selectMood(v.id)}
                  className={`flex items-center justify-between gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? "liquid-pill-active text-white"
                      : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className={isSelected ? "text-white shrink-0" : `${v.accentClass} shrink-0`}>
                      <VibeIcon vibe={v.id} size={12} weight="duotone" />
                    </span>
                    <span className="truncate">{v.label}</span>
                  </span>
                  {cnt !== undefined ? (
                    <span className="text-[10px] tabular-nums opacity-60 shrink-0">{cnt}</span>
                  ) : isSelected ? (
                    <Check size={11} weight="bold" className="shrink-0" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div ref={containerRef} className="relative flex flex-wrap items-center gap-1 px-0.5 py-0.5">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={handleToggle}
        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
          activeMeta || open
            ? "liquid-pill-active text-white"
            : "liquid-pill text-white/80 hover:text-white"
        }`}
      >
        <span className={activeMeta ? "text-white" : "text-violet-200"}>
          {activeMeta ? (
            <VibeIcon vibe={activeMeta.id} size={12} weight="duotone" />
          ) : (
            <SquaresFour size={12} weight="duotone" />
          )}
        </span>
        <span>{activeMeta ? `Mood: ${activeMeta.label}` : "All Moods"}</span>
        <CaretDown
          size={11}
          weight="bold"
          className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {activeMeta && (
        <button
          type="button"
          title="Clear mood filter"
          aria-label="Clear mood filter"
          onClick={() => selectMood("all")}
          className="flex h-6 w-6 items-center justify-center rounded-full liquid-pill text-white/70 hover:text-white"
        >
          <X size={11} weight="bold" />
        </button>
      )}

      <span className="mx-0.5 h-3.5 w-px bg-white/10" aria-hidden="true" />

      {quickMoods.map((v) => {
        const active = value === v.id;
        const cnt = countForVibe ? countForVibe(v.id) : undefined;
        return (
          <button
            key={v.id}
            type="button"
            onClick={() => selectMood(active ? "all" : v.id)}
            className={`relative rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
              active
                ? "text-white"
                : "text-white/65 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 480, damping: 32 }}
                className="absolute inset-0 rounded-full liquid-pill-active"
              />
            )}
            <span className="relative z-10 flex items-center gap-1">
              <span className={active ? "text-white" : v.accentClass}>
                <VibeIcon vibe={v.id} size={12} weight="duotone" />
              </span>
              <span>{v.label}</span>
              {cnt !== undefined && (
                <span className="text-[10px] tabular-nums opacity-60">{cnt}</span>
              )}
            </span>
          </button>
        );
      })}

      {typeof document !== "undefined" ? createPortal(popoverNode, document.body) : null}
    </div>
  );
}
