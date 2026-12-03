import { useEffect, useRef, useState } from "react";
import { CaretDown, Check } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

interface LiquidSelectProps<T extends string = string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
}

export function LiquidSelect<T extends string = string>({
  value,
  options,
  onChange,
  placeholder = "Select...",
}: LiquidSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-10 w-full items-center justify-between gap-2 rounded-xl liquid-pill px-3.5 text-left text-xs text-white transition-all hover:bg-white/[0.08] ${
          open ? "ring-1 ring-violet-400/60" : ""
        }`}
      >
        <span className="truncate font-medium">
          {selected ? selected.label : placeholder}
        </span>
        <CaretDown
          size={14}
          weight="bold"
          className={`shrink-0 text-violet-300 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 480, damping: 32 }}
            className="liquid-popover absolute left-0 right-0 z-50 mt-1.5 max-h-60 overflow-y-auto rounded-2xl p-1.5"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? "liquid-pill-active text-white"
                      : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">{opt.label}</div>
                    {opt.description && (
                      <div className="truncate text-[10px] text-white/45">
                        {opt.description}
                      </div>
                    )}
                  </div>
                  {isSelected && (
                    <Check size={14} weight="bold" className="shrink-0 text-violet-200" />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
