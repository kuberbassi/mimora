import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  BackupExportSummary,
  BackupInfo,
  CategoryCounts,
  CloudSyncResult,
  Collection,
  ExternalGifResult,
  ExternalSearchResponse,
  FfmpegStatus,
  GifItem,
  GoogleDriveStatus,
  ImportSummary,
  RestoreSummary,
  SearchResponse,
  UpdateInfo,
} from "./types";

export function mediaUrl(localPath: string): string {
  const trimmed = localPath.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return convertFileSrc(trimmed);
}

export async function searchGifs(params: {
  query?: string;
  universe?: string;
  vibe?: string;
  sourceType?: "local" | "provider";
  favoritesOnly?: boolean;
  recentOnly?: boolean;
  collectionId?: string;
}): Promise<SearchResponse> {
  return invoke("search_gifs", {
    query: params.query ?? null,
    universe: params.universe ?? null,
    vibe: params.vibe ?? null,
    sourceType: params.sourceType ?? null,
    favoritesOnly: params.favoritesOnly ?? false,
    recentOnly: params.recentOnly ?? false,
    collectionId: params.collectionId ?? null,
  });
}

export async function getCategoryCounts(
  universe?: string,
  sourceType?: "local" | "provider"
): Promise<CategoryCounts> {
  return invoke("get_category_counts", {
    universe: universe ?? null,
    sourceType: sourceType ?? null,
  });
}

export async function toggleFavorite(gifId: string): Promise<boolean> {
  return invoke("toggle_favorite", { gifId });
}

export async function setFavorite(gifId: string, favorite: boolean): Promise<boolean> {
  return invoke("set_favorite", { gifId, favorite });
}

export async function updateGifMetadata(
  gifId: string,
  title: string,
  universe: string,
  primaryVibe: string,
  tags: string[]
): Promise<void> {
  return invoke("update_gif_metadata", {
    gifId,
    title,
    universe,
    primaryVibe,
    tags,
  });
}

export async function deleteGif(gifId: string): Promise<void> {
  return invoke("delete_gif", { gifId });
}

export async function importFolder(
  folderPath: string,
  copyToLibrary = false
): Promise<ImportSummary> {
  return invoke("import_folder", { folderPath, copyToLibrary });
}

export async function importFiles(filePaths: string[]): Promise<ImportSummary> {
  return invoke("import_files", { filePaths });
}

export interface CustomImportOptions {
  title?: string;
  universe?: string;
  primaryVibe?: string;
  extraTags?: string[];
  favorite?: boolean;
}

export async function importCustomFiles(
  filePaths: string[],
  options: CustomImportOptions = {}
): Promise<ImportSummary> {
  return invoke("import_custom_files", {
    filePaths,
    title: options.title?.trim() || null,
    universe: options.universe || null,
    primaryVibe: options.primaryVibe || null,
    extraTags: options.extraTags ?? null,
    favorite: options.favorite ?? false,
  });
}

export async function copyAndUseGif(
  gifId: string,
  fromPicker = false,
  explicitMode?: "link" | "file" | "mp4"
): Promise<string> {
  return invoke("copy_and_use_gif", {
    gifId,
    fromPicker,
    explicitMode: explicitMode ?? null,
  });
}

export async function hidePicker(): Promise<void> {
  return invoke("hide_picker");
}

export async function showPicker(): Promise<void> {
  return invoke("show_picker");
}

export async function pickerReady(): Promise<boolean> {
  return invoke("picker_ready");
}

export async function listCollections(): Promise<Collection[]> {
  return invoke("list_collections");
}

export async function createCollection(
  name: string,
  description?: string
): Promise<Collection> {
  return invoke("create_collection", { name, description: description ?? "" });
}

export async function addToCollection(
  collectionId: string,
  gifId: string
): Promise<void> {
  return invoke("add_to_collection", { collectionId, gifId });
}

export async function removeFromCollection(
  collectionId: string,
  gifId: string
): Promise<void> {
  return invoke("remove_from_collection", { collectionId, gifId });
}

export async function renameCollection(
  collectionId: string,
  name: string
): Promise<void> {
  return invoke("rename_collection", { collectionId, name });
}

export async function deleteCollection(collectionId: string): Promise<void> {
  return invoke("delete_collection", { collectionId });
}

export async function getSettings(): Promise<AppSettings> {
  return invoke("get_settings");
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  return invoke("save_settings", { settings });
}

export async function clearRecentHistory(): Promise<void> {
  return invoke("clear_recent_history");
}

export async function matchOwnedUrls(urls: string[]): Promise<Record<string, string>> {
  return invoke("match_owned_urls", { urls });
}

export async function getBackupInfo(): Promise<BackupInfo> {
  return invoke("get_backup_info");
}

export async function exportBackup(destPath: string): Promise<BackupExportSummary> {
  return invoke("export_backup", { destPath });
}

export async function restoreBackup(srcPath: string): Promise<RestoreSummary> {
  return invoke("restore_backup", { srcPath });
}

export async function factoryReset(): Promise<void> {
  return invoke("factory_reset");
}

export async function searchKlipyGifs(
  query: string,
  page = 1
): Promise<ExternalSearchResponse> {
  return invoke("search_klipy_gifs", { query, page });
}

export async function starKlipyGif(item: ExternalGifResult): Promise<string> {
  return invoke("star_klipy_gif", { item });
}

export async function useKlipyGif(
  item: ExternalGifResult,
  fromPicker = true
): Promise<string> {
  return invoke("use_klipy_gif", { item, fromPicker });
}

export async function getFfmpegStatus(): Promise<FfmpegStatus> {
  return invoke("get_ffmpeg_status");
}

export async function installFfmpeg(): Promise<FfmpegStatus> {
  return invoke("install_ffmpeg");
}

export async function prepareDragFile(gifId: string): Promise<string> {
  return invoke("prepare_drag_file", { gifId });
}

export async function importFromUrl(
  url: string,
  favorite = false,
  options: Omit<CustomImportOptions, "favorite"> = {}
): Promise<GifItem> {
  return invoke("import_from_url", {
    url,
    favorite,
    title: options.title?.trim() || null,
    universe: options.universe || null,
    primaryVibe: options.primaryVibe || null,
    extraTags: options.extraTags ?? null,
  });
}

export async function getAppVersion(): Promise<string> {
  return invoke("get_app_version");
}

export async function openExternalUrl(url: string): Promise<void> {
  return invoke("open_external_url", { url });
}

export async function openLogsDir(): Promise<void> {
  return invoke("open_logs_dir");
}

export async function getCachedUpdate(): Promise<UpdateInfo | null> {
  return invoke("get_cached_update");
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  return invoke("check_for_update");
}

export async function downloadAndInstallUpdate(info: UpdateInfo): Promise<void> {
  return invoke("download_and_install_update", { info });
}

export async function getGdriveStatus(): Promise<GoogleDriveStatus> {
  return invoke("get_gdrive_status");
}

export async function saveGdriveOAuthClient(
  clientId?: string,
  clientSecret?: string
): Promise<GoogleDriveStatus> {
  return invoke("save_gdrive_oauth_client", {
    clientId: clientId?.trim() || null,
    clientSecret: clientSecret?.trim() || null,
  });
}

export async function connectGdrive(): Promise<GoogleDriveStatus> {
  return invoke("connect_gdrive");
}

export async function disconnectGdrive(): Promise<GoogleDriveStatus> {
  return invoke("disconnect_gdrive");
}

export async function setGdriveAutoSync(enabled: boolean): Promise<GoogleDriveStatus> {
  return invoke("set_gdrive_auto_sync", { enabled });
}

export async function syncGdriveNow(): Promise<CloudSyncResult> {
  return invoke("sync_gdrive_now");
}

export async function restoreGdriveBackup(): Promise<RestoreSummary> {
  return invoke("restore_gdrive_backup");
}
