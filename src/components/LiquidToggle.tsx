import { motion } from "motion/react";

interface LiquidToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
}

export function LiquidToggle({
  checked,
  onChange,
  label,
  description,
}: LiquidToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-4 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
    >
      {(label || description) && (
        <div className="space-y-0.5">
          {label && <span className="block text-xs font-medium text-white/85">{label}</span>}
          {description && (
            <span className="block text-[11px] text-white/45">{description}</span>
          )}
        </div>
      )}

      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-all duration-200 ${
          checked
            ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_0_14px_rgba(139,92,246,0.45)]"
            : "bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_0_0_1px_rgba(255,255,255,0.1)] group-hover:bg-white/15"
        }`}
      >
        <motion.span
          layout
          transition={{ type: "spring", stiffness: 520, damping: 32 }}
          className={`h-5 w-5 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.4)] ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}
