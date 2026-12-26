import { useEffect, useRef, useState } from "react";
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

export function useUpdater(onToast: (msg: string) => void, autoUpdateEnabled = true) {
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const autoUpdateRef = useRef(autoUpdateEnabled);
  autoUpdateRef.current = autoUpdateEnabled;
  const checkingRef = useRef(checkingUpdate);
  checkingRef.current = checkingUpdate;
  const installingRef = useRef(installingUpdate);
  installingRef.current = installingUpdate;
  const lastCheckAtRef = useRef(0);

  useEffect(() => {
    getAppVersion().then(setAppVersion).catch(() => {});
    getCachedUpdate()
      .then((cached) => {
        if (cached) setUpdateInfo(cached);
      })
      .catch(() => {});

    const unlistenChecking = listen<boolean>("update-checking", (ev) => {
      const next = Boolean(ev.payload);
      checkingRef.current = next;
      setCheckingUpdate(next);
    });
    const unlistenChecked = listen<UpdateInfo>("update-checked", (ev) => {
      if (ev.payload) {
        setUpdateInfo(ev.payload);
        setUpdateError(null);
      }
    });
    const unlistenAvail = listen<UpdateInfo>("update-available", (ev) => {
      if (ev.payload) {
        setUpdateInfo(ev.payload);
        if (ev.payload.updateAvailable && !installingRef.current && !autoUpdateRef.current) {
          onToastRef.current(`Update v${ev.payload.latestVersion} available in Settings`);
        }
      }
    });
    const unlistenInstalling = listen<boolean>("update-installing", (ev) => {
      const active = Boolean(ev.payload);
      installingRef.current = active;
      setInstallingUpdate(active);
      if (active) {
        setUpdateError(null);
        setUpdateProgress((prev) =>
          prev ?? { stage: "downloading", downloadedBytes: 0, totalBytes: 0, percent: 0 }
        );
      } else {
        setUpdateProgress(null);
      }
    });
    const unlistenProg = listen<UpdateProgress>("update-progress", (ev) => {
      if (ev.payload) {
        installingRef.current = true;
        setInstallingUpdate(true);
        setUpdateProgress(ev.payload);
      }
    });
    const unlistenErr = listen<string>("update-error", (ev) => {
      const msg = String(ev.payload || "Update failed");
      installingRef.current = false;
      setInstallingUpdate(false);
      setUpdateProgress(null);
      setUpdateError(msg);
      onToastRef.current(`Update failed: ${msg}`);
    });

    return () => {
      unlistenChecking.then((fn) => fn());
      unlistenChecked.then((fn) => fn());
      unlistenAvail.then((fn) => fn());
      unlistenInstalling.then((fn) => fn());
      unlistenProg.then((fn) => fn());
      unlistenErr.then((fn) => fn());
    };
  }, []);

  const runInstall = async (info: UpdateInfo) => {
    if (installingRef.current) return;
    installingRef.current = true;
    setInstallingUpdate(true);
    setUpdateError(null);
    setUpdateProgress({ stage: "downloading", downloadedBytes: 0, totalBytes: 0, percent: 0 });
    try {
      await downloadAndInstallUpdate(info);
    } catch (e) {
      const msg = String(e);
      setUpdateError(msg);
      onToastRef.current(`Update failed: ${msg}`);
      installingRef.current = false;
      setInstallingUpdate(false);
      setUpdateProgress(null);
    }
  };

  const handleCheckUpdate = async () => {
    if (checkingRef.current || installingRef.current) return;
    if (Date.now() - lastCheckAtRef.current < 2500) return;
    lastCheckAtRef.current = Date.now();
    checkingRef.current = true;
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const info = await checkForUpdate();
      setUpdateInfo(info);
      if (info.updateAvailable && info.downloadUrl && autoUpdateRef.current) {
        onToastRef.current(`Installing Mimora v${info.latestVersion}...`);
        checkingRef.current = false;
        setCheckingUpdate(false);
        await runInstall(info);
        return;
      }
      onToastRef.current(
        info.updateAvailable
          ? `Mimora v${info.latestVersion} is available`
          : `You are up to date (v${info.currentVersion})`
      );
    } catch (e) {
      const msg = String(e);
      setUpdateError(msg);
      onToastRef.current(msg);
    } finally {
      checkingRef.current = false;
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo || installingRef.current) return;
    await runInstall(updateInfo);
  };

  const handleOpenGitHub = async (url = "https://github.com/kuberbassi/mimora") => {
    try {
      await openExternalUrl(url);
    } catch (e) {
      onToastRef.current(String(e));
    }
  };

  const handleOpenLogs = async () => {
    try {
      await openLogsDir();
    } catch (e) {
      onToastRef.current(String(e));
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
