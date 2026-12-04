export type UniverseId = "all" | "anime_cartoon" | "live_meme";

export type VibeId =
  | "all"
  | "laugh"
  | "hype"
  | "sarcasm"
  | "shock"
  | "sad"
  | "love"
  | "reply"
  | "me_irl"
  | "general";

export type PasteMode = "smart" | "link" | "file" | "mp4";

export interface VibeMeta {
  id: Exclude<VibeId, "all">;
  label: string;
}

export const VIBES: VibeMeta[] = [
  { id: "laugh", label: "Laugh" },
  { id: "hype", label: "Hype" },
  { id: "sarcasm", label: "Shade" },
  { id: "shock", label: "Shock" },
  { id: "sad", label: "Sad" },
  { id: "love", label: "Love" },
  { id: "reply", label: "Reply" },
  { id: "me_irl", label: "Me IRL" },
  { id: "general", label: "General" },
];

export interface GifItem {
  id: string;
  title: string;
  filename: string;
  localPath: string;
  mimeType: string;
  universe: string;
  primaryVibe: string;
  tags: string[];
  isFavorite: boolean;
  useCount: number;
  lastUsedAt: string | null;
  createdAt: string;
  sourceProvider: string | null;
  sourceUrl: string | null;
  shareUrl: string | null;
  posterPath: string | null;
  previewPath: string | null;
  gifPath: string | null;
  mp4Path: string | null;
}

export interface SearchResponse {
  items: GifItem[];
  suggestion: string | null;
}

export interface VibeCount {
  vibe: string;
  count: number;
}

export interface CategoryCounts {
  total: number;
  animeCartoon: number;
  liveMeme: number;
  vibes: VibeCount[];
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  itemCount: number;
  createdAt: string;
}

export interface ImportSummary {
  imported: number;
  duplicates: number;
  failed: number;
}

export interface AppSettings {
  shortcut: string;
  autoPaste: boolean;
  closeToTray: boolean;
  pasteMode: PasteMode;
  klipyApiKey: string;
  alwaysAnimateGrid: boolean;
  autoUpdateCheck: boolean;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
  downloadUrl: string | null;
  assetName: string | null;
  assetSize: number;
  sha256Digest: string | null;
  notes: string;
}

export interface UpdateProgress {
  stage: "downloading" | "verifying" | "launching";
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface BackupInfo {
  autoBackupPath: string;
  lastAutoBackup: string | null;
  totalGifs: number;
  hasApiKey: boolean;
}

export interface RestoreSummary {
  gifsRestored: number;
  collectionsRestored: number;
  apiKeyRestored: boolean;
}

export interface FfmpegStatus {
  installed: boolean;
  path: string | null;
  source: string | null;
}

export interface FfmpegProgress {
  stage: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface ExternalGifResult {
  id: string;
  provider: string;
  title: string;
  previewUrl: string;
  downloadUrl: string;
  tags: string[];
}

export interface ExternalSearchResponse {
  results: ExternalGifResult[];
  hasMore: boolean;
}
