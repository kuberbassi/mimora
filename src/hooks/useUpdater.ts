import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  checkForUpdate,
  downloadAndInstallUpdate,
  getAppVersion,
  getCachedUpdate,
  openExternalUrl,
  openLogsDir,
} from "../api";
import type { UpdateInfo, UpdateProgress } from "../types";

export function useUpdater(onToast: (msg: string) => void) {
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  useEffect(() => {
    getAppVersion().then(setAppVersion).catch(() => {});
    getCachedUpdate()
      .then((cached) => {
        if (cached) setUpdateInfo(cached);
      })
      .catch(() => {});

    const unlistenAvail = listen<UpdateInfo>("update-available", (ev) => {
      if (ev.payload) {
        setUpdateInfo(ev.payload);
        if (ev.payload.updateAvailable) {
          onToast(`Update v${ev.payload.latestVersion} available in Settings`);
        }
      }
    });
    const unlistenProg = listen<UpdateProgress>("update-progress", (ev) => {
      if (ev.payload) setUpdateProgress(ev.payload);
    });
    return () => {
      unlistenAvail.then((fn) => fn());
      unlistenProg.then((fn) => fn());
    };
  }, []);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const info = await checkForUpdate();
      setUpdateInfo(info);
      onToast(
        info.updateAvailable
          ? `Mimora v${info.latestVersion} is available`
          : `You are up to date (v${info.currentVersion})`
      );
    } catch (e) {
      const msg = String(e);
      setUpdateError(msg);
      onToast(msg);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo || installingUpdate) return;
    setInstallingUpdate(true);
    setUpdateError(null);
    setUpdateProgress({ stage: "downloading", downloadedBytes: 0, totalBytes: 0, percent: 0 });
    try {
      await downloadAndInstallUpdate(updateInfo);
    } catch (e) {
      const msg = String(e);
      setUpdateError(msg);
      onToast(`Update failed: ${msg}`);
      setInstallingUpdate(false);
      setUpdateProgress(null);
    }
  };

  const handleOpenGitHub = async (url = "https://github.com/kuberbassi/mimora") => {
    try {
      await openExternalUrl(url);
    } catch (e) {
      onToast(String(e));
    }
  };

  const handleOpenLogs = async () => {
    try {
      await openLogsDir();
    } catch (e) {
      onToast(String(e));
    }
  };

  return {
    appVersion,
    updateInfo,
    checkingUpdate,
    installingUpdate,
    updateProgress,
    updateError,
    handleCheckUpdate,
    handleInstallUpdate,
    handleOpenGitHub,
    handleOpenLogs,
  };
}
