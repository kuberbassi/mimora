import {
  CloudRain,
  Coffee,
  Confetti,
  Crosshair,
  Eye,
  FilmStrip,
  Fire,
  HandWaving,
  Heart,
  Lightning,
  MoonStars,
  PersonSimple,
  Skull,
  SmileyAngry,
  SmileyWink,
  SquaresFour,
  Tag,
  VideoCamera,
} from "@phosphor-icons/react";

export function VibeIcon({
  vibe,
  size = 14,
  weight = "duotone",
}: {
  vibe: string;
  size?: number;
  weight?: "regular" | "bold" | "duotone" | "fill";
}) {
  switch (vibe) {
    case "laugh":
      return <SmileyWink size={size} weight={weight} />;
    case "fun":
      return <Confetti size={size} weight={weight} />;
    case "hype":
      return <Fire size={size} weight={weight} />;
    case "love":
      return <Heart size={size} weight={weight} />;
    case "rage":
      return <SmileyAngry size={size} weight={weight} />;
    case "shock":
      return <Lightning size={size} weight={weight} />;
    case "sarcasm":
      return <Eye size={size} weight={weight} />;
    case "serious":
      return <Crosshair size={size} weight={weight} />;
    case "tired":
      return <MoonStars size={size} weight={weight} />;
    case "relax":
      return <Coffee size={size} weight={weight} />;
    case "dead":
      return <Skull size={size} weight={weight} />;
    case "sad":
      return <CloudRain size={size} weight={weight} />;
    case "reply":
      return <HandWaving size={size} weight={weight} />;
    case "me_irl":
      return <PersonSimple size={size} weight={weight} />;
    case "general":
      return <Tag size={size} weight={weight} />;
    default:
      return <SquaresFour size={size} weight={weight} />;
  }
}

export function UniverseIcon({
  universe,
  size = 14,
  weight = "duotone",
}: {
  universe: string;
  size?: number;
  weight?: "regular" | "bold" | "duotone" | "fill";
}) {
  switch (universe) {
    case "anime_cartoon":
      return <FilmStrip size={size} weight={weight} />;
    case "live_meme":
      return <VideoCamera size={size} weight={weight} />;
    default:
      return <SquaresFour size={size} weight={weight} />;
  }
}
