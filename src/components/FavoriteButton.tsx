import { Heart } from "@phosphor-icons/react";
import { motion } from "motion/react";

interface FavoriteButtonProps {
  favorite: boolean;
  onToggle: () => void;
  className?: string;
}

export function FavoriteButton({ favorite, onToggle, className = "" }: FavoriteButtonProps) {
  return (
    <motion.button
      type="button"
      whileHover={{ scale: 1.14 }}
      whileTap={{ scale: 0.85 }}
      transition={{ type: "spring", stiffness: 500, damping: 24 }}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      aria-label={favorite ? "Remove favourite" : "Add to favourites"}
      aria-pressed={favorite}
      className={`rounded-full p-1.5 border transition-colors ${
        favorite
          ? "bg-rose-500 border-rose-300/60 text-white opacity-100 shadow-[0_0_12px_rgba(244,63,94,0.5)]"
          : "bg-black/65 border-white/15 text-white/80 hover:text-rose-300 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
      } ${className}`}
    >
      <Heart size={13} weight={favorite ? "fill" : "bold"} />
    </motion.button>
  );
}
