export type UniverseId = "all" | "anime_cartoon" | "live_meme";

export type VibeId =
  | "all"
  | "laugh"
  | "fun"
  | "hype"
  | "love"
  | "rage"
  | "shock"
  | "sarcasm"
  | "serious"
  | "tired"
  | "relax"
  | "dead"
  | "sad"
  | "reply"
  | "me_irl"
  | "general";

export type PasteMode = "smart" | "link" | "file" | "mp4";

export interface VibeMeta {
  id: Exclude<VibeId, "all">;
  label: string;
  accentClass: string;
}

export const VIBES: VibeMeta[] = [
  { id: "laugh", label: "Laugh", accentClass: "text-amber-300" },
  { id: "fun", label: "Fun", accentClass: "text-emerald-300" },
  { id: "hype", label: "Hype", accentClass: "text-orange-300" },
  { id: "love", label: "Love", accentClass: "text-rose-300" },
  { id: "rage", label: "Rage", accentClass: "text-red-400" },
  { id: "shock", label: "Shock", accentClass: "text-cyan-300" },
  { id: "sarcasm", label: "Shade", accentClass: "text-violet-300" },
  { id: "serious", label: "Serious", accentClass: "text-indigo-300" },
  { id: "tired", label: "Tired", accentClass: "text-slate-300" },
  { id: "relax", label: "Relax", accentClass: "text-lime-300" },
  { id: "dead", label: "Dead", accentClass: "text-zinc-300" },
  { id: "sad", label: "Sad", accentClass: "text-sky-300" },
  { id: "reply", label: "Reply", accentClass: "text-teal-300" },
  { id: "me_irl", label: "Me IRL", accentClass: "text-fuchsia-300" },
  { id: "general", label: "General", accentClass: "text-white/60" },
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
  alwaysAnimateGrid: boolean;
  autoUpdateCheck: boolean;
  launchAtStartup: boolean;
  offlineMode?: boolean;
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
}

export interface BackupExportSummary {
  mediaFilesIncluded: number;
  mediaFilesUnavailable: number;
}

export interface GoogleDriveStatus {
  configured: boolean;
  hasBundledClient: boolean;
  hasCustomClient: boolean;
  connected: boolean;
  accountEmail: string | null;
  accountName: string | null;
  cloudSyncEnabled: boolean;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  cloudItemCount: number;
  cloudArchiveBytes: number;
}

export interface CloudSyncResult {
  uploadedZip: boolean;
  uploadedManifest: boolean;
  totalItems: number;
  localMediaFiles: number;
  localMediaUnavailable: number;
  syncedAt: string;
}

export interface RestoreSummary {
  gifsRestored: number;
  collectionsRestored: number;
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
