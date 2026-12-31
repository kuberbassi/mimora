import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  Clock,
  FilmStrip,
  FolderPlus,
  GearSix,
  Globe,
  HardDrives,
  Heart,
  Keyboard,
  Lightning,
  LinkSimple,
  MagnifyingGlass,
  Minus,
  Queue,
  SquaresFour,
  Stack,
  Trash,
  VideoCamera,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import {
  addToCollection,
  clearRecentHistory,
  connectGdrive,
  copyAndUseGif,
  createCollection,
  deleteCollection,
  deleteGif,
  disconnectGdrive,
  exportBackup,
  factoryReset,
  getBackupInfo,
  getCategoryCounts,
  getFfmpegStatus,
  getGdriveStatus,
  getSettings,
  importCustomFiles,
  importFolder,
  importFromUrl,
  installFfmpeg,
  listCollections,
  removeFromCollection,
  renameCollection,
  restoreBackup,
  restoreGdriveBackup,
  saveGdriveOAuthClient,
  saveSettings,
  searchGifs,
  setFavorite,
  setGdriveAutoSync,
  showPicker,
  syncGdriveNow,
  updateGifMetadata,
  type CustomImportOptions,
} from "./api";
import mimoraLogo from "./assets/mimora-squircle.png";
import { CollectionsBar } from "./components/CollectionsBar";
import { DiscoverView } from "./components/DiscoverView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { MediaTile } from "./components/MediaTile";
import { MoodFilterBar } from "./components/MoodFilterBar";
import {
  EditReactionModal,
  FactoryResetModal,
  ImportUrlModal,
} from "./components/ReactionModals";
import { SettingsView } from "./components/SettingsView";
import { formatShortcutTokens } from "./components/ShortcutRecorder";
import { TriageView } from "./components/TriageView";
import { VirtualMediaGrid } from "./components/VirtualMediaGrid";
import { useUpdater } from "./hooks/useUpdater";
import type {
  AppSettings,
  BackupInfo,
  CategoryCounts,
  Collection,
  FfmpegProgress,
  FfmpegStatus,
  GifItem,
  GoogleDriveStatus,
  UniverseId,
  VibeId,
} from "./types";

type NavSection =
  | "all"
  | "local"
  | "triage"
  | "favorites"
  | "recent"
  | "collections"
  | "discover"
  | "settings";

export function App() {
  const [section, setSection] = useState<NavSection>("all");
  const [selectedUniverse, setSelectedUniverse] = useState<UniverseId>("all");
  const [selectedVibe, setSelectedVibe] = useState<VibeId>("all");
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [searchSuggestion, setSearchSuggestion] = useState<string | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [isVisible, setIsVisible] = useState(() => !document.hidden);
  const [isMinimized, setIsMinimized] = useState(false);
  const [counts, setCounts] = useState<CategoryCounts>({
    total: 0,
    animeCartoon: 0,
    liveMeme: 0,
    vibes: [],
  });
  const [triageGeneralCount, setTriageGeneralCount] = useState(0);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    shortcut: "CommandOrControl+Shift+G",
    autoPaste: true,
    closeToTray: true,
    pasteMode: "smart",
    alwaysAnimateGrid: true,
    autoUpdateCheck: true,
    launchAtStartup: true,
  });
  const [backupInfo, setBackupInfo] = useState<BackupInfo | null>(null);
  const [gdriveStatus, setGdriveStatus] = useState<GoogleDriveStatus | null>(null);
  const [gdriveBusy, setGdriveBusy] = useState(false);
  const [ffmpegStatus, setFfmpegStatus] = useState<FfmpegStatus>({
    installed: false,
    path: null,
    source: null,
  });
  const [installingFfmpeg, setInstallingFfmpeg] = useState(false);
  const [ffmpegProgress, setFfmpegProgress] = useState<FfmpegProgress | null>(null);
  const [confirmedGeneralIds, setConfirmedGeneralIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem("mimora.triagedGeneralIds");
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [droppedUploadFiles, setDroppedUploadFiles] = useState<string[]>([]);
  const [importingUrl, setImportingUrl] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GifItem | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const refreshSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const sectionRef = useRef(section);
  sectionRef.current = section;
  const selectedCollectionIdRef = useRef(selectedCollectionId);
  selectedCollectionIdRef.current = selectedCollectionId;
  const gifsRef = useRef(gifs);
  gifsRef.current = gifs;
  const appWin = getCurrentWindow();

  const hasCategoryFilters = section === "all" || section === "local";

  const showToast = (msg: string) => {
    setStatusBanner(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusBanner(null);
      toastTimerRef.current = null;
    }, 3000);
  };

  const updater = useUpdater(showToast, settings.autoUpdateCheck);

  const refreshBackupInfo = () => {
    getBackupInfo().then(setBackupInfo).catch(() => {});
  };

  const refreshLibrary = async (resetScroll = true) => {
    const seq = ++refreshSeqRef.current;
    try {
      const cols = await listCollections();
      if (seq !== refreshSeqRef.current) return;
      setCollections(cols);

      if (section === "collections") {
        const hasValidSelection =
          selectedCollectionId !== null && cols.some((c) => c.id === selectedCollectionId);
        if (!hasValidSelection) {
          if (cols.length > 0) {
            setSelectedCollectionId(cols[0].id);
          } else {
            if (selectedCollectionId !== null) setSelectedCollectionId(null);
            setGifs([]);
            setSearchSuggestion(null);
            getCategoryCounts(undefined, undefined)
              .then((c) => {
                if (seq !== refreshSeqRef.current) return;
                setCounts(c);
                const g = c.vibes.find((v) => v.vibe === "general")?.count ?? 0;
                setTriageGeneralCount(g);
              })
              .catch(() => {});
          }
          return;
        }
      }

      const sourceFilter = section === "local" ? "local" : undefined;
      const universeFilter =
        hasCategoryFilters && selectedUniverse !== "all" ? selectedUniverse : undefined;
      const hasSubset = Boolean(universeFilter || sourceFilter);

      const [res, catCounts, globalCounts] = await Promise.all([
        searchGifs({
          query: section === "triage" ? undefined : query,
          universe: universeFilter,
          vibe:
            section === "triage"
              ? "general"
              : hasCategoryFilters && selectedVibe !== "all"
                ? selectedVibe
                : undefined,
          sourceType: sourceFilter,
          favoritesOnly: section === "favorites",
          recentOnly: section === "recent",
          collectionId:
            section === "collections" && selectedCollectionId
              ? selectedCollectionId
              : undefined,
        }),
        getCategoryCounts(universeFilter, sourceFilter),
        hasSubset ? getCategoryCounts(undefined, undefined) : Promise.resolve(null),
      ]);
      if (seq !== refreshSeqRef.current) return;
      setGifs(res.items);
      setSearchSuggestion(res.suggestion);
      setCounts(catCounts);
      const globalGeneral =
        (globalCounts ?? catCounts).vibes.find((v) => v.vibe === "general")?.count ?? 0;
      setTriageGeneralCount(globalGeneral);
      if (resetScroll && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    } catch (e) {
      showToast(String(e));
    }
  };

  useEffect(() => {
    getSettings()
      .then((s) => {
        setSettings(s);
        setSettingsLoaded(true);
      })
      .catch(() => setSettingsLoaded(true));
    getFfmpegStatus().then(setFfmpegStatus).catch(() => {});
    getGdriveStatus().then(setGdriveStatus).catch(() => {});
    refreshBackupInfo();

    const unlistenSettings = listen<AppSettings>("settings-changed", (ev) => {
      if (ev.payload) {
        setSettings(ev.payload);
        setSettingsLoaded(true);
      }
    });
    const unlistenGdrive = listen<GoogleDriveStatus>("gdrive-status-changed", (ev) => {
      if (ev.payload) setGdriveStatus(ev.payload);
    });
    const unlistenProgress = listen<FfmpegProgress>("ffmpeg-progress", (ev) => {
      if (ev.payload) setFfmpegProgress(ev.payload);
    });
    const unlistenImport = listen<{ scanned: number; file: string }>("import-progress", (ev) => {
      if (ev.payload?.scanned) {
        showToast(`Scanning folder... (${ev.payload.scanned} files)`);
      }
    });
    return () => {
      unlistenSettings.then((fn) => fn());
      unlistenGdrive.then((fn) => fn());
      unlistenProgress.then((fn) => fn());
      unlistenImport.then((fn) => fn());
    };
  }, []);

  const refreshLibraryRef = useRef(refreshLibrary);
  refreshLibraryRef.current = refreshLibrary;

  useEffect(() => {
    refreshLibrary(true);
    if (section === "settings") {
      refreshBackupInfo();
      getFfmpegStatus().then(setFfmpegStatus).catch(() => {});
      getGdriveStatus().then(setGdriveStatus).catch(() => {});
    }
  }, [section, selectedUniverse, selectedVibe, selectedCollectionId, query]);

  useEffect(() => {
    let batchTimer: number | null = null;
    const unlisten = listen("media-batch-ready", () => {
      if (batchTimer !== null) return;
      batchTimer = window.setTimeout(() => {
        batchTimer = null;
        if (sectionRef.current !== "discover" && sectionRef.current !== "settings") {
          refreshLibraryRef.current(false);
        }
      }, 700);
    });
    const unlistenLibrary = listen("library-changed", () => {
      if (sectionRef.current !== "discover" && sectionRef.current !== "settings") {
        refreshLibraryRef.current(false);
      }
    });
    return () => {
      if (batchTimer !== null) window.clearTimeout(batchTimer);
      unlisten.then((fn) => fn());
      unlistenLibrary.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    const onVis = () => setIsVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    const unlistenMin = listen<boolean>("main-minimized", (ev) => {
      setIsMinimized(Boolean(ev.payload));
    });
    const unlistenDrop =
      typeof appWin.onDragDropEvent === "function"
        ? appWin.onDragDropEvent((ev) => {
            if (ev.payload.type === "drop") {
              const mediaFiles = ev.payload.paths.filter((p) =>
                /\.(gif|webp|mp4|webm|apng|png|jpe?g)$/i.test(p)
              );
              if (mediaFiles.length > 0) {
                setDroppedUploadFiles(mediaFiles);
                setUrlModalOpen(true);
              }
            }
          })
        : null;
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      unlistenMin.then((fn) => fn());
      unlistenDrop?.then((fn) => fn());
    };
  }, [appWin]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        e.key === "/" &&
        tag !== "INPUT" &&
        tag !== "TEXTAREA" &&
        tag !== "SELECT" &&
        !target?.isContentEditable &&
        searchInputRef.current
      ) {
        e.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleImportFolder = async () => {
    try {
      const selected = await open({ directory: true, multiple: false });
      if (typeof selected === "string") {
        const res = await importFolder(selected, true);
        showToast(`Imported ${res.imported} items into Mimora vault (${res.duplicates} duplicates skipped)`);
        refreshLibrary(true);
        refreshBackupInfo();
      }
    } catch (err) {
      showToast(`Folder import failed: ${String(err)}`);
    }
  };

  const refreshCounts = useCallback(() => {
    const activeSec = sectionRef.current;
    const sourceFilter = activeSec === "local" ? "local" : undefined;
    const useCats = activeSec === "all" || activeSec === "local";
    const universeFilter = useCats && selectedUniverse !== "all" ? selectedUniverse : undefined;
    const hasSubset = Boolean(universeFilter || sourceFilter);
    Promise.all([
      getCategoryCounts(universeFilter, sourceFilter),
      hasSubset ? getCategoryCounts(undefined, undefined) : Promise.resolve(null),
    ])
      .then(([catCounts, globalCounts]) => {
        setCounts(catCounts);
        const globalGeneral =
          (globalCounts ?? catCounts).vibes.find((v) => v.vibe === "general")?.count ?? 0;
        setTriageGeneralCount(globalGeneral);
      })
      .catch(() => {});
  }, [selectedUniverse]);

  const handleToggleFavorite = useCallback(async (item: GifItem) => {
    const snapshot = gifsRef.current;
    const nextFav = !item.isFavorite;
    setGifs((prev) =>
      sectionRef.current === "favorites" && !nextFav
        ? prev.filter((g) => g.id !== item.id)
        : prev.map((g) => (g.id === item.id ? { ...g, isFavorite: nextFav } : g))
    );
    try {
      await setFavorite(item.id, nextFav);
    } catch (err) {
      setGifs(snapshot);
      showToast(String(err));
    }
  }, []);

  const handleUseItem = useCallback(async (it: GifItem) => {
    try {
      const mode = await copyAndUseGif(it.id, false);
      showToast(
        mode === "link"
          ? `Copied native GIF link for "${it.title}"`
          : mode === "mp4"
            ? `Copied MP4 loop for "${it.title}"`
            : `Copied GIF file for "${it.title}"`
      );
    } catch (err) {
      showToast(String(err));
    }
  }, []);

  const handleCopyLinkItem = useCallback(async (it: GifItem) => {
    try {
      await copyAndUseGif(it.id, false, "link");
      showToast(`Copied native GIF link for "${it.title}"`);
    } catch (err) {
      showToast(String(err));
    }
  }, []);

  const handleEditItem = useCallback((it: GifItem) => {
    setEditingItem(it);
  }, []);

  const handleRemoveFromCollectionItem = useCallback(async (it: GifItem) => {
    const colId = selectedCollectionIdRef.current;
    if (!colId) return;
    const snapshot = gifsRef.current;
    setGifs((prev) => prev.filter((g) => g.id !== it.id));
    setCollections((prev) =>
      prev.map((c) => (c.id === colId ? { ...c, itemCount: Math.max(0, c.itemCount - 1) } : c))
    );
    showToast(`Removed "${it.title}" from pack`);
    try {
      await removeFromCollection(colId, it.id);
    } catch (err) {
      setGifs(snapshot);
      refreshLibrary(false);
      showToast(String(err));
    }
  }, []);

  const handleSaveSettings = async (override?: AppSettings, silent = false) => {
    const prev = settings;
    const next = override ?? settings;
    setSettings(next);
    try {
      await saveSettings(next);
      refreshBackupInfo();
      if (!silent) showToast("Settings saved");
    } catch (err) {
      setSettings(prev);
      showToast(String(err));
    }
  };

  const handleExportBackup = async () => {
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const dest = await save({
        defaultPath: `mimora-backup-${dateStr}.zip`,
        filters: [{ name: "Mimora Backup", extensions: ["zip"] }],
      });
      if (!dest) return;
      showToast("Creating portable backup...");
      const summary = await exportBackup(dest);
      refreshBackupInfo();
      const unavailableNotice = summary.mediaFilesUnavailable
        ? `; ${summary.mediaFilesUnavailable} local media files were unavailable`
        : "";
      showToast(
        `ZIP backup created (${summary.mediaFilesIncluded} media files included${unavailableNotice})`
      );
    } catch (e) {
      showToast(`Export failed: ${String(e)}`);
    }
  };

  const handleRestoreBackup = async () => {
    try {
      const src = await open({
        multiple: false,
        filters: [{ name: "Mimora Backup", extensions: ["zip", "json"] }],
      });
      if (typeof src !== "string") return;
      const summary = await restoreBackup(src);
      const updatedSettings = await getSettings();
      setSettings(updatedSettings);
      refreshBackupInfo();
      await refreshLibrary(true);
      showToast(`Restored ${summary.gifsRestored} GIFs, ${summary.collectionsRestored} packs, and settings`);
    } catch (e) {
      showToast(`Restore failed: ${String(e)}`);
    }
  };

  const handleFactoryReset = async () => {
    try {
      await factoryReset();
      const fresh = await getSettings();
      setSettings(fresh);
      setSelectedCollectionId(null);
      setConfirmedGeneralIds(new Set());
      try {
        localStorage.removeItem("mimora.triagedGeneralIds");
      } catch {
        // Ignore storage errors
      }
      setConfirmResetOpen(false);
      refreshBackupInfo();
      await refreshLibrary(true);
      showToast("Factory reset complete. You can restore a backup anytime.");
    } catch (e) {
      showToast(`Reset failed: ${String(e)}`);
    }
  };

  const handleConnectGdrive = async () => {
    setGdriveBusy(true);
    try {
      const next = await connectGdrive();
      setGdriveStatus(next);
      showToast(`Connected Google Drive${next.accountEmail ? ` (${next.accountEmail})` : ""}`);
    } catch (e) {
      showToast(`Google Drive connection failed: ${String(e)}`);
    } finally {
      setGdriveBusy(false);
    }
  };

  const handleDisconnectGdrive = async () => {
    setGdriveBusy(true);
    try {
      const next = await disconnectGdrive();
      setGdriveStatus(next);
      showToast("Disconnected Google Drive");
    } catch (e) {
      showToast(String(e));
    } finally {
      setGdriveBusy(false);
    }
  };

  const handleToggleGdriveAutoSync = async (enabled: boolean) => {
    try {
      const next = await setGdriveAutoSync(enabled);
      setGdriveStatus(next);
      showToast(enabled ? "Google Drive auto-sync enabled" : "Google Drive auto-sync paused");
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleSyncGdriveNow = async () => {
    setGdriveBusy(true);
    try {
      showToast("Syncing library and KLIPY references to Google Drive...");
      const res = await syncGdriveNow();
      const next = await getGdriveStatus();
      setGdriveStatus(next);
      const unavailableNotice = res.localMediaUnavailable
        ? `, ${res.localMediaUnavailable} local media files unavailable`
        : "";
      showToast(
        `Synced ${res.totalItems} items (${res.localMediaFiles} local media${unavailableNotice}) to Google Drive`
      );
    } catch (e) {
      const next = await getGdriveStatus().catch(() => null);
      if (next) setGdriveStatus(next);
      showToast(`Google Drive sync failed: ${String(e)}`);
    } finally {
      setGdriveBusy(false);
    }
  };

  const handleRestoreGdrive = async () => {
    setGdriveBusy(true);
    try {
      showToast("Restoring library from Google Drive...");
      const summary = await restoreGdriveBackup();
      const updatedSettings = await getSettings();
      setSettings(updatedSettings);
      refreshBackupInfo();
      await refreshLibrary(true);
      showToast(
        `Restored ${summary.gifsRestored} reactions and ${summary.collectionsRestored} packs from Google Drive`
      );
    } catch (e) {
      showToast(`Google Drive restore failed: ${String(e)}`);
    } finally {
      setGdriveBusy(false);
    }
  };

  const handleSaveGdriveOAuthClient = async (clientId: string, clientSecret: string) => {
    try {
      const next = await saveGdriveOAuthClient(clientId, clientSecret);
      setGdriveStatus(next);
      showToast(clientId.trim() ? "Saved custom Google OAuth client" : "Cleared custom Google OAuth client");
    } catch (e) {
      showToast(String(e));
    }
  };

  const handleInstallFfmpeg = async () => {
    setInstallingFfmpeg(true);
    setFfmpegProgress({ stage: "downloading", downloadedBytes: 0, totalBytes: 0, percent: 0 });
    try {
      const st = await installFfmpeg();
      setFfmpegStatus(st);
      showToast("FFmpeg installed for offline conversion");
    } catch (e) {
      showToast(`FFmpeg install failed: ${String(e)}`);
    } finally {
      setInstallingFfmpeg(false);
      setFfmpegProgress(null);
    }
  };

  const handleClearRecentHistory = async () => {
    const snapshot = gifsRef.current;
    if (sectionRef.current === "recent") {
      setGifs([]);
    }
    showToast("Cleared recent history");
    try {
      await clearRecentHistory();
    } catch (e) {
      setGifs(snapshot);
      showToast(String(e));
    }
  };

  const handleImportUrl = async (
    targetUrl: string,
    favorite = true,
    clearQuery = false,
    options: Omit<CustomImportOptions, "favorite"> = {}
  ): Promise<boolean> => {
    setImportingUrl(true);
    try {
      const item = await importFromUrl(targetUrl, favorite, options);
      setUrlModalOpen(false);
      setDroppedUploadFiles([]);
      if (clearQuery) setQuery("");
      showToast(`Imported "${item.title}"`);
      refreshBackupInfo();
      await refreshLibrary(true);
      return true;
    } catch (e) {
      showToast(`Import failed: ${String(e)}`);
      return false;
    } finally {
      setImportingUrl(false);
    }
  };

  const handleUploadCustomFiles = async (
    filePaths: string[],
    options: CustomImportOptions
  ): Promise<boolean> => {
    setImportingUrl(true);
    try {
      const res = await importCustomFiles(filePaths, options);
      setUrlModalOpen(false);
      setDroppedUploadFiles([]);
      showToast(
        `Uploaded ${res.imported} custom item${res.imported === 1 ? "" : "s"} into vault` +
          (res.duplicates > 0 ? ` (${res.duplicates} duplicates)` : "") +
          (res.failed > 0 ? ` (${res.failed} unsupported/failed)` : "")
      );
      refreshBackupInfo();
      await refreshLibrary(true);
      return true;
    } catch (e) {
      showToast(`Upload failed: ${String(e)}`);
      return false;
    } finally {
      setImportingUrl(false);
    }
  };

  const countForVibe = (id: string) =>
    counts.vibes.find((v) => v.vibe === id)?.count ?? 0;

  const pruneConfirmedGeneralId = useCallback((gifId: string) => {
    setConfirmedGeneralIds((prev) => {
      if (!prev.has(gifId)) return prev;
      const next = new Set(prev);
      next.delete(gifId);
      try {
        localStorage.setItem("mimora.triagedGeneralIds", JSON.stringify([...next]));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  }, []);

  const handleConfirmGeneral = (gifId: string) => {
    setConfirmedGeneralIds((prev) => {
      const next = new Set(prev);
      next.add(gifId);
      try {
        localStorage.setItem("mimora.triagedGeneralIds", JSON.stringify([...next]));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  };

  const triageItems = gifs.filter(
    (g) => g.primaryVibe === "general" && !confirmedGeneralIds.has(g.id)
  );
  const triageBadgeCount =
    section === "triage"
      ? triageItems.length
      : Math.max(0, triageGeneralCount - confirmedGeneralIds.size);

  const navItems: { id: NavSection; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "all", label: "Library", icon: <SquaresFour size={16} weight="duotone" /> },
    { id: "local", label: "Local", icon: <HardDrives size={16} weight="duotone" /> },
    {
      id: "triage",
      label: "Triage",
      icon: <Queue size={16} weight="duotone" />,
      badge: triageBadgeCount > 0 ? triageBadgeCount : undefined,
    },
    { id: "favorites", label: "Favourites", icon: <Heart size={16} weight="duotone" /> },
    { id: "recent", label: "Recent", icon: <Clock size={16} weight="duotone" /> },
    { id: "collections", label: "Collections", icon: <Stack size={16} weight="duotone" /> },
    ...(!settings.offlineMode
      ? [{ id: "discover" as NavSection, label: "Discover", icon: <Globe size={16} weight="duotone" /> }]
      : []),
    {
      id: "settings",
      label: "Settings",
      icon: <GearSix size={16} weight="duotone" />,
      badge: updater.updateInfo?.updateAvailable ? 1 : undefined,
    },
  ];

  const universeTabs: { id: UniverseId; label: string; count: number; icon: React.ReactNode }[] = [
    { id: "all", label: "All", count: counts.total, icon: <SquaresFour size={14} weight="duotone" /> },
    { id: "anime_cartoon", label: "Anime & Cartoons", count: counts.animeCartoon, icon: <FilmStrip size={14} weight="duotone" /> },
    { id: "live_meme", label: "Live & Memes", count: counts.liveMeme, icon: <VideoCamera size={14} weight="duotone" /> },
  ];

  return (
    <div className="h-screen w-screen select-none overflow-hidden bg-transparent">
      <div className="liquid-shell flex h-full w-full flex-col overflow-hidden rounded-[26px]">
        <div
          className="pointer-events-none absolute -top-36 left-1/4 h-96 w-96 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(124, 58, 237, 0.24) 0%, rgba(124, 58, 237, 0) 70%)",
          }}
        />
        <div
          className="pointer-events-none absolute -bottom-16 right-1/6 h-[26rem] w-[26rem] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(192, 38, 211, 0.18) 0%, rgba(192, 38, 211, 0) 70%)",
          }}
        />
        <div
          className="pointer-events-none absolute top-1/2 -left-32 h-80 w-80 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(99, 102, 241, 0.2) 0%, rgba(99, 102, 241, 0) 70%)",
          }}
        />

        {/* Titlebar */}
        <header
          data-tauri-drag-region
          className="relative z-10 flex h-14 shrink-0 items-center justify-between border-b border-white/10 px-4"
        >
          <div data-tauri-drag-region className="flex items-center gap-3">
            <img
              src={mimoraLogo}
              alt="Mimora"
              className="h-8 w-8 rounded-[22%] shadow-md shadow-violet-600/30 ring-1 ring-white/20 object-cover"
            />
            <span className="text-[15px] font-semibold tracking-tight text-white">Mimora</span>
            <span className="rounded-full liquid-bar px-2.5 py-0.5 text-[11px] font-medium text-violet-200/85">
              {counts.total} items
            </span>
          </div>

          {section !== "discover" && section !== "settings" && section !== "triage" && (
            <div className="relative w-full max-w-md mx-4">
              <MagnifyingGlass
                size={15}
                weight="bold"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-violet-300"
              />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search or paste a GIF link (press /)"
                className="w-full rounded-full liquid-pill py-1.5 pl-9 pr-8 text-xs text-white placeholder:text-white/40 focus:outline-none focus:ring-1 focus:ring-violet-400/50"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/45 hover:text-white"
                >
                  <X size={14} weight="bold" />
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => showPicker()}
              className="flex items-center gap-1.5 rounded-full liquid-pill px-3 py-1.5 text-xs font-medium text-violet-100"
            >
              <Lightning size={14} weight="duotone" className="text-violet-300" />
              Quick Picker
            </button>
            <button
              type="button"
              onClick={() => {
                setDroppedUploadFiles([]);
                setUrlModalOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-full liquid-pill px-3 py-1.5 text-xs font-medium text-white/90"
            >
              <LinkSimple size={14} weight="duotone" className="text-violet-300" />
              Import / Upload
            </button>
            <button
              type="button"
              onClick={handleImportFolder}
              className="flex items-center gap-1.5 rounded-full liquid-pill-active px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <FolderPlus size={14} weight="duotone" />
              Import Folder
            </button>

            <div className="ml-2 flex items-center gap-1">
              <button
                type="button"
                onClick={() => appWin.minimize()}
                className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
              >
                <Minus size={14} weight="bold" />
              </button>
              <button
                type="button"
                onClick={() => appWin.close()}
                className="rounded-full p-1.5 text-white/60 hover:bg-rose-500/75 hover:text-white"
              >
                <X size={14} weight="bold" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="relative z-10 flex flex-1 overflow-hidden">
          <aside className="flex w-52 shrink-0 flex-col justify-between border-r border-white/10 p-3">
            <nav className="space-y-1">
              {navItems.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                      active ? "text-white" : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active"
                        transition={{ type: "spring", stiffness: 460, damping: 32 }}
                        className="absolute inset-0 rounded-xl liquid-pill-active"
                      />
                    )}
                    <span className="relative z-10 flex w-full items-center justify-between gap-2">
                      <span className="flex items-center gap-2.5">
                        {item.icon}
                        {item.label}
                      </span>
                      {item.badge !== undefined && (
                        <span className="rounded-full bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                          {item.badge}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="liquid-surface rounded-2xl p-3.5 text-[11px] text-white/65 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-violet-200">
                <Keyboard size={14} weight="duotone" />
                Quick Picker
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {formatShortcutTokens(settings.shortcut).map((k, idx, arr) => (
                  <span key={`${k}-${idx}`} className="flex items-center gap-1">
                    <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white/90 border border-white/12">
                      {k}
                    </kbd>
                    {idx < arr.length - 1 && (
                      <span className="text-[10px] text-white/35">+</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </aside>

          {/* Content Area */}
          <main className="flex flex-1 flex-col overflow-hidden p-4">
            {hasCategoryFilters && (
              <div className="mb-2.5 flex flex-col gap-1.5 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-full p-1 liquid-bar">
                    {universeTabs.map((u) => {
                      const active = selectedUniverse === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setSelectedUniverse(u.id)}
                          className={`relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? "text-white"
                              : "text-white/60 hover:bg-white/[0.07] hover:text-white"
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="universe-pill"
                              transition={{ type: "spring", stiffness: 460, damping: 32 }}
                              className="absolute inset-0 rounded-full liquid-pill-active"
                            />
                          )}
                          <span className="relative z-10 flex items-center gap-1.5">
                            {u.icon}
                            {u.label}
                            <span className="text-[10px] opacity-65">{u.count}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="text-[11px] font-medium text-white/45">
                    {gifs.length} reactions
                  </span>
                </div>

                <MoodFilterBar
                  value={selectedVibe}
                  onChange={setSelectedVibe}
                  layoutId="main-vibe-pill"
                  countForVibe={countForVibe}
                />
              </div>
            )}

            {section === "collections" && (
              <CollectionsBar
                collections={collections}
                selectedId={selectedCollectionId}
                onSelect={setSelectedCollectionId}
                onCreate={async (name) => {
                  if (!name) {
                    showToast("Type a collection name first");
                    return;
                  }
                  try {
                    const created = await createCollection(name);
                    setSelectedCollectionId(created.id);
                    showToast(`Created pack "${created.name}"`);
                    await refreshLibrary(true);
                  } catch (err) {
                    showToast(`Could not create collection: ${String(err)}`);
                  }
                }}
                onRename={async (col, nextName) => {
                  try {
                    await renameCollection(col.id, nextName);
                    showToast(`Renamed pack to "${nextName}"`);
                    await refreshLibrary(false);
                  } catch (err) {
                    showToast(`Could not rename collection: ${String(err)}`);
                  }
                }}
                onDelete={async (col) => {
                  try {
                    await deleteCollection(col.id);
                    if (selectedCollectionId === col.id) setSelectedCollectionId(null);
                    showToast(`Deleted "${col.name}"`);
                    await refreshLibrary(true);
                  } catch (err) {
                    showToast(`Could not delete collection: ${String(err)}`);
                  }
                }}
              />
            )}

            {query.trim().startsWith("http") && section !== "discover" && section !== "settings" && (
              <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl liquid-bar px-3.5 py-2 text-xs text-white/80 shrink-0">
                <span className="truncate">Detected GIF/Media link: {query.trim()}</span>
                <button
                  type="button"
                  disabled={importingUrl}
                  onClick={() => handleImportUrl(query.trim(), true, true)}
                  className="shrink-0 rounded-full liquid-pill-active px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {importingUrl ? "Importing..." : "Import URL"}
                </button>
              </div>
            )}

            {searchSuggestion &&
              query.trim() &&
              !query.trim().startsWith("http") &&
              section !== "discover" &&
              section !== "settings" &&
              section !== "triage" && (
                <div className="mb-2.5 flex items-center gap-2 rounded-2xl liquid-bar px-3.5 py-2 text-xs text-white/70 shrink-0">
                  <span>Did you mean</span>
                  <button
                    type="button"
                    onClick={() => setQuery(searchSuggestion)}
                    className="rounded-full liquid-pill-active px-2.5 py-0.5 text-xs font-semibold text-white"
                  >
                    {searchSuggestion}
                  </button>
                </div>
              )}

            {section === "recent" && (
              <div className="mb-3 flex items-center justify-between shrink-0 px-1">
                <span className="text-xs font-medium text-white/55">
                  {gifs.length} recent reactions
                </span>
                {gifs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearRecentHistory}
                    className="flex items-center gap-1.5 rounded-full liquid-pill px-3 py-1 text-xs font-medium text-rose-200 hover:text-white"
                  >
                    <Trash size={13} weight="bold" />
                    Clear History
                  </button>
                )}
              </div>
            )}

            {section === "triage" ? (
              <ErrorBoundary key="triage" fallbackTitle="Triage view hit an error">
                <TriageView
                  items={triageItems}
                  onUpdated={(patch) => {
                    if (patch) {
                      if (patch.primaryVibe !== "general") {
                        pruneConfirmedGeneralId(patch.id);
                        setGifs((prev) => prev.filter((g) => g.id !== patch.id));
                      } else {
                        setGifs((prev) =>
                          prev.map((g) =>
                            g.id === patch.id
                              ? {
                                  ...g,
                                  title: patch.title,
                                  universe: patch.universe,
                                  primaryVibe: patch.primaryVibe,
                                  isFavorite: patch.isFavorite,
                                }
                              : g
                          )
                        );
                      }
                      refreshCounts();
                    } else {
                      refreshLibrary(false);
                    }
                  }}
                  onConfirmGeneral={handleConfirmGeneral}
                  onToast={showToast}
                />
              </ErrorBoundary>
            ) : section === "discover" ? (
              <ErrorBoundary key="discover" fallbackTitle="Discover view hit an error">
                <DiscoverView
                  onFavoriteToast={(msg) => showToast(msg)}
                  onSyncComplete={() => {
                    refreshCounts();
                    refreshBackupInfo();
                  }}
                  onToast={showToast}
                  onOpenSettings={() => setSection("settings")}
                />
              </ErrorBoundary>
            ) : section === "settings" ? (
              <ErrorBoundary key="settings" fallbackTitle="Settings view hit an error">
                <SettingsView
                  settings={settings}
                  appVersion={updater.appVersion}
                  backupInfo={backupInfo}
                  ffmpegStatus={ffmpegStatus}
                  installingFfmpeg={installingFfmpeg}
                  ffmpegProgress={ffmpegProgress}
                  updateInfo={updater.updateInfo}
                  checkingUpdate={updater.checkingUpdate}
                  installingUpdate={updater.installingUpdate}
                  updateProgress={updater.updateProgress}
                  updateError={updater.updateError}
                  onSaveSettings={handleSaveSettings}
                  onExportBackup={handleExportBackup}
                  onRestoreBackup={handleRestoreBackup}
                  onRequestFactoryReset={() => setConfirmResetOpen(true)}
                  onInstallFfmpeg={handleInstallFfmpeg}
                  onCheckUpdate={updater.handleCheckUpdate}
                  onInstallUpdate={updater.handleInstallUpdate}
                  onOpenGitHub={updater.handleOpenGitHub}
                  onOpenLogs={updater.handleOpenLogs}
                  gdriveStatus={gdriveStatus}
                  gdriveBusy={gdriveBusy}
                  onConnectGdrive={handleConnectGdrive}
                  onDisconnectGdrive={handleDisconnectGdrive}
                  onToggleGdriveAutoSync={handleToggleGdriveAutoSync}
                  onSyncGdriveNow={handleSyncGdriveNow}
                  onRestoreGdrive={handleRestoreGdrive}
                  onSaveGdriveOAuthClient={handleSaveGdriveOAuthClient}
                />
              </ErrorBoundary>
            ) : section === "collections" && collections.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-white/60">
                <Stack size={32} weight="duotone" className="mb-2 text-violet-300/70" />
                <p className="text-sm font-medium text-white/85">No custom collections yet</p>
                <p className="mt-1 max-w-sm text-xs text-white/45">
                  Type a pack name above and click Create, then add reactions from Library or Local via the edit icon.
                </p>
              </div>
            ) : gifs.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-white/55">
                <p className="text-sm font-medium">
                  {section === "collections"
                    ? "This collection pack is empty"
                    : section === "recent"
                      ? "No recent history yet"
                      : "No reactions match this filter"}
                </p>
                <p className="mt-1 text-xs text-white/35">
                  {section === "collections"
                    ? "Click the edit icon on any GIF in Library or Local to add it to this pack"
                    : searchSuggestion
                      ? `Try searching for "${searchSuggestion}" instead`
                      : "Try another search term or switch categories above"}
                </p>
              </div>
            ) : !settingsLoaded ? (
              <div className="flex-1" />
            ) : (
              <VirtualMediaGrid
                items={gifs}
                variant="main"
                scrollContainerRef={scrollContainerRef}
                getKey={(item) => item.id}
                renderItem={(item) => (
                  <MediaTile
                    item={item}
                    alwaysAnimate={settings.alwaysAnimateGrid && isVisible && !isMinimized}
                    onUse={handleUseItem}
                    onCopyLink={handleCopyLinkItem}
                    onToggleFavorite={handleToggleFavorite}
                    onEdit={handleEditItem}
                    onRemoveFromCollection={
                      section === "collections" && selectedCollectionId
                        ? handleRemoveFromCollectionItem
                        : undefined
                    }
                  />
                )}
              />
            )}
          </main>
        </div>

        {/* Toast */}
        <AnimatePresence>
          {statusBanner && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              className="fixed bottom-5 right-5 z-50 rounded-full liquid-pill-active px-4 py-2 text-xs font-semibold text-white shadow-xl"
            >
              {statusBanner}
            </motion.div>
          )}
        </AnimatePresence>

        <EditReactionModal
          item={editingItem}
          collections={collections}
          defaultCollectionId={selectedCollectionId}
          onClose={() => setEditingItem(null)}
          onSave={async (patch) => {
            const snapshot = gifsRef.current;
            try {
              await updateGifMetadata(
                patch.id,
                patch.title,
                patch.universe,
                patch.primaryVibe,
                patch.tags
              );
              if (patch.collectionId) {
                await addToCollection(patch.collectionId, patch.id);
                listCollections().then(setCollections).catch(() => {});
              }
              setEditingItem(null);
              setGifs((prev) =>
                prev
                  .map((g) =>
                    g.id === patch.id
                      ? {
                          ...g,
                          title: patch.title,
                          universe: patch.universe,
                          primaryVibe: patch.primaryVibe,
                          tags: patch.tags,
                        }
                      : g
                  )
                  .filter((g) => {
                    if (!hasCategoryFilters) return true;
                    if (selectedUniverse !== "all" && g.universe !== selectedUniverse) return false;
                    if (selectedVibe !== "all" && g.primaryVibe !== selectedVibe) return false;
                    return true;
                  })
              );
              if (patch.primaryVibe !== "general") {
                pruneConfirmedGeneralId(patch.id);
              }
              refreshCounts();
              showToast("Saved changes");
            } catch (err) {
              setGifs(snapshot);
              showToast(String(err));
            }
          }}
          onDelete={async (id) => {
            const snapshot = gifsRef.current;
            try {
              await deleteGif(id);
              setEditingItem(null);
              pruneConfirmedGeneralId(id);
              setGifs((prev) => prev.filter((g) => g.id !== id));
              setCounts((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }));
              listCollections().then(setCollections).catch(() => {});
              refreshCounts();
              showToast("Deleted reaction");
            } catch (err) {
              setGifs(snapshot);
              refreshLibrary(false);
              showToast(String(err));
            }
          }}
        />

        <ImportUrlModal
          open={urlModalOpen}
          importing={importingUrl}
          initialFiles={droppedUploadFiles}
          onClose={() => {
            setUrlModalOpen(false);
            setDroppedUploadFiles([]);
          }}
          onImport={(url, fav, opts) => handleImportUrl(url, fav, false, opts)}
          onUploadFiles={handleUploadCustomFiles}
        />

        <FactoryResetModal
          open={confirmResetOpen}
          onClose={() => setConfirmResetOpen(false)}
          onConfirm={handleFactoryReset}
        />
      </div>
    </div>
  );
}

export default App;
