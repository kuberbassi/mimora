import { useState } from "react";
import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  ArrowsClockwise,
  CloudArrowDown,
  CloudCheck,
  Cpu,
  DownloadSimple,
  FolderOpen,
  GithubLogo,
  GoogleLogo,
  Key,
  ShieldCheck,
  SignOut,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import type {
  AppSettings,
  BackupInfo,
  FfmpegProgress,
  FfmpegStatus,
  GoogleDriveStatus,
  PasteMode,
  UpdateInfo,
  UpdateProgress,
} from "../types";
import { LiquidSelect } from "./LiquidSelect";
import { LiquidToggle } from "./LiquidToggle";
import { ShortcutRecorder } from "./ShortcutRecorder";

const PASTE_MODE_OPTIONS = [
  {
    value: "smart" as PasteMode,
    label: "Smart (Auto)",
    description: "GIF link in Discord, MP4 loop in WhatsApp, GIF file elsewhere",
  },
  {
    value: "link" as PasteMode,
    label: "Native GIF Link",
    description: "Direct URL embed where supported",
  },
  {
    value: "mp4" as PasteMode,
    label: "MP4 Loop",
    description: "Best for WhatsApp and Telegram",
  },
  {
    value: "file" as PasteMode,
    label: "GIF File",
    description: "Copies local .gif file to clipboard",
  },
];

interface SettingsViewProps {
  settings: AppSettings;
  appVersion: string;
  backupInfo: BackupInfo | null;
  ffmpegStatus: FfmpegStatus;
  installingFfmpeg: boolean;
  ffmpegProgress: FfmpegProgress | null;
  updateInfo: UpdateInfo | null;
  checkingUpdate: boolean;
  installingUpdate: boolean;
  updateProgress: UpdateProgress | null;
  updateError: string | null;
  onSaveSettings: (override?: AppSettings, silent?: boolean) => void;
  onExportBackup: () => void;
  onRestoreBackup?: () => void;
  onRequestFactoryReset: () => void;
  onInstallFfmpeg: () => void;
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
  onOpenGitHub: (url?: string) => void;
  onOpenLogs?: () => void;
  gdriveStatus?: GoogleDriveStatus | null;
  gdriveBusy?: boolean;
  onConnectGdrive?: () => void;
  onDisconnectGdrive?: () => void;
  onToggleGdriveAutoSync?: (enabled: boolean) => void;
  onSyncGdriveNow?: () => void;
  onRestoreGdrive?: () => void;
  onSaveGdriveOAuthClient?: (clientId: string, clientSecret: string) => void;
}

export function SettingsView({
  settings,
  appVersion,
  backupInfo,
  ffmpegStatus,
  installingFfmpeg,
  ffmpegProgress,
  updateInfo,
  checkingUpdate,
  installingUpdate,
  updateProgress,
  updateError,
  onSaveSettings,
  onExportBackup,
  onRequestFactoryReset,
  onInstallFfmpeg,
  onCheckUpdate,
  onInstallUpdate,
  onOpenGitHub,
  onOpenLogs,
  gdriveStatus,
  gdriveBusy = false,
  onConnectGdrive,
  onDisconnectGdrive,
  onToggleGdriveAutoSync,
  onSyncGdriveNow,
  onRestoreGdrive,
  onSaveGdriveOAuthClient,
}: SettingsViewProps) {
  const [showOAuthSetup, setShowOAuthSetup] = useState(false);
  const [oauthClientId, setOauthClientId] = useState("");
  const [oauthClientSecret, setOauthClientSecret] = useState("");

  const formatBytes = (bytes: number) => {
    if (!bytes) return "0 MB";
    const mb = bytes / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
  };
  return (
    <div className="flex-1 overflow-y-auto p-1.5">
      <div className="max-w-2xl space-y-5 pb-6">
        {/* Picker & Tray */}
        <div className="liquid-surface rounded-2xl p-5 space-y-5">
          <h2 className="text-sm font-semibold tracking-tight text-white">
            Picker &amp; Tray
          </h2>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                Global Shortcut
              </span>
              <ShortcutRecorder
                value={settings.shortcut}
                onConfirm={(next) => onSaveSettings({ ...settings, shortcut: next })}
              />
            </div>

            <div>
              <span className="mb-2 block px-0.5 text-[11px] font-medium text-white/65">
                Paste Format
              </span>
              <LiquidSelect
                value={settings.pasteMode}
                options={PASTE_MODE_OPTIONS}
                onChange={(val) => onSaveSettings({ ...settings, pasteMode: val }, true)}
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
            <LiquidToggle
              checked={settings.autoPaste}
              onChange={(val) => onSaveSettings({ ...settings, autoPaste: val }, true)}
              label="Auto-paste on select"
              description="Restores previous window and pastes immediately"
            />

            <LiquidToggle
              checked={settings.closeToTray}
              onChange={(val) => onSaveSettings({ ...settings, closeToTray: val }, true)}
              label="Close to system tray"
              description="Keeps Quick Picker active in background"
            />

            <LiquidToggle
              checked={settings.launchAtStartup}
              onChange={(val) =>
                onSaveSettings({ ...settings, launchAtStartup: val }, true)
              }
              label="Start with Windows"
              description="Launches Mimora silently in the tray when you sign in"
            />

            <LiquidToggle
              checked={settings.alwaysAnimateGrid}
              onChange={(val) =>
                onSaveSettings({ ...settings, alwaysAnimateGrid: val }, true)
              }
              label="Animate grid previews"
              description="Plays crisp GIFs smoothly like Discover (turn off for static posters)"
            />
          </div>
        </div>

        {/* Backup & Reset */}
        <div className="liquid-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck size={17} weight="duotone" className="text-emerald-300" />
              <h2 className="text-sm font-semibold tracking-tight text-white">
                Backup &amp; Reset
              </h2>
            </div>
            {backupInfo?.lastAutoBackup && (
              <span className="text-[11px] text-white/45">
                Last snapshot:{" "}
                {new Date(backupInfo.lastAutoBackup).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-white/55">
            Connect Google Drive to sync and restore your library automatically across installs, or export an extra portable ZIP copy locally.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={onExportBackup}
              className="flex items-center gap-1.5 rounded-full liquid-pill px-4 py-2 text-xs font-semibold text-white/90"
            >
              <CloudArrowDown size={15} weight="duotone" />
              Export ZIP
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={onRequestFactoryReset}
              className="ml-auto flex items-center gap-1.5 rounded-full bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/25 px-4 py-2 text-xs font-semibold text-rose-200"
            >
              <ArrowCounterClockwise size={14} weight="bold" />
              Factory Reset
            </motion.button>
          </div>

          {/* Google Drive Cloud Backup */}
          {gdriveStatus && (
            <div className="mt-2 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GoogleLogo size={16} weight="bold" className="text-violet-300" />
                  <span className="text-xs font-semibold text-white">
                    Google Drive Cloud Backup
                  </span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                    gdriveStatus.connected
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/25"
                      : "bg-white/10 text-white/55 border border-white/10"
                  }`}
                >
                  {gdriveStatus.connected
                    ? gdriveStatus.accountEmail || "Connected"
                    : "Not connected"}
                </span>
              </div>

              <p className="text-[11px] leading-relaxed text-white/55">
                Automatically backs up your portable ZIP archive (local GIFs/videos) and KLIPY link references to your private Google Drive App Data folder.
              </p>

              {gdriveStatus.connected ? (
                <div className="space-y-3">
                  <LiquidToggle
                    checked={gdriveStatus.cloudSyncEnabled}
                    onChange={(val) => onToggleGdriveAutoSync?.(val)}
                    label="Automatic Google Drive sync"
                    description="Syncs manifest and media changes quietly in the background"
                  />

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/45">
                    {gdriveStatus.lastSyncAt && (
                      <span>
                        Last synced:{" "}
                        {new Date(gdriveStatus.lastSyncAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    )}
                    {gdriveStatus.cloudItemCount > 0 && (
                      <span>
                        • {gdriveStatus.cloudItemCount} items ({formatBytes(gdriveStatus.cloudArchiveBytes)})
                      </span>
                    )}
                  </div>

                  {gdriveStatus.lastSyncError && (
                    <p className="text-[11px] text-rose-300">{gdriveStatus.lastSyncError}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <motion.button
                      type="button"
                      disabled={gdriveBusy}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={onSyncGdriveNow}
                      className="flex items-center gap-1.5 rounded-full liquid-pill-active px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <CloudCheck size={14} weight="duotone" />
                      {gdriveBusy ? "Syncing..." : "Sync Now"}
                    </motion.button>

                    <motion.button
                      type="button"
                      disabled={gdriveBusy}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={onRestoreGdrive}
                      className="flex items-center gap-1.5 rounded-full liquid-pill px-3.5 py-1.5 text-xs font-medium text-white/90 disabled:opacity-50"
                    >
                      <CloudArrowDown size={14} weight="duotone" />
                      Restore from Drive
                    </motion.button>

                    <button
                      type="button"
                      disabled={gdriveBusy}
                      onClick={onDisconnectGdrive}
                      className="ml-auto flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-medium text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-50"
                    >
                      <SignOut size={13} />
                      Disconnect
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <motion.button
                      type="button"
                      disabled={gdriveBusy || !gdriveStatus.configured}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={onConnectGdrive}
                      className="flex items-center gap-1.5 rounded-full liquid-pill-active px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <GoogleLogo size={14} weight="bold" />
                      {gdriveBusy ? "Waiting for browser..." : "Connect Google Drive"}
                    </motion.button>

                    <button
                      type="button"
                      onClick={() => setShowOAuthSetup((v) => !v)}
                      className="flex items-center gap-1 rounded-full liquid-pill px-3 py-1.5 text-[11px] font-medium text-white/75 hover:text-white"
                    >
                      <Key size={13} />
                      {gdriveStatus.hasCustomClient
                        ? "Edit Custom OAuth Client"
                        : "Custom OAuth Client"}
                    </button>
                  </div>

                  {!gdriveStatus.configured && (
                    <p className="text-[11px] text-amber-200/80">
                      Add your Google Desktop OAuth Client ID and Secret above (or configure them in GitHub Actions release secrets).
                    </p>
                  )}

                  {showOAuthSetup && (
                    <div className="space-y-2 rounded-xl bg-black/25 p-3 border border-white/[0.06]">
                      <input
                        value={oauthClientId}
                        onChange={(e) => setOauthClientId(e.target.value)}
                        placeholder="Google Desktop OAuth Client ID"
                        className="h-8 w-full rounded-lg liquid-pill px-3 text-[11px] text-white placeholder:text-white/35 focus:outline-none"
                      />
                      <input
                        type="password"
                        value={oauthClientSecret}
                        onChange={(e) => setOauthClientSecret(e.target.value)}
                        placeholder="Google Desktop OAuth Client Secret"
                        className="h-8 w-full rounded-lg liquid-pill px-3 text-[11px] text-white placeholder:text-white/35 focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSaveGdriveOAuthClient?.("", "");
                            setOauthClientId("");
                            setOauthClientSecret("");
                            setShowOAuthSetup(false);
                          }}
                          className="rounded-full px-3 py-1 text-[11px] text-white/60 hover:text-white"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSaveGdriveOAuthClient?.(oauthClientId, oauthClientSecret);
                            setShowOAuthSetup(false);
                          }}
                          className="rounded-full liquid-pill-active px-3 py-1 text-[11px] font-semibold text-white"
                        >
                          Save Client
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Offline Media Engine (FFmpeg Sidecar) */}
        <div className="liquid-surface rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu size={17} weight="duotone" className="text-violet-300" />
              <h2 className="text-sm font-semibold tracking-tight text-white">
                Offline Media Engine (FFmpeg)
              </h2>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                ffmpegStatus.installed
                  ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/25"
                  : "bg-white/10 text-white/55 border border-white/10"
              }`}
            >
              {ffmpegStatus.installed ? `Ready (${ffmpegStatus.source})` : "Not installed"}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-white/55">
            Converts local-only MP4/WebM clips to GIF (and back to MP4 for WhatsApp) offline. Stored inside Mimora&apos;s app data folder and removed automatically on Factory Reset.
          </p>

          {!ffmpegStatus.installed && (
            <div className="space-y-2.5">
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                disabled={installingFfmpeg}
                onClick={onInstallFfmpeg}
                className="rounded-full liquid-pill-active px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {installingFfmpeg
                  ? ffmpegProgress?.stage === "extracting"
                    ? "Extracting ffmpeg.exe..."
                    : `Downloading FFmpeg (${ffmpegProgress?.percent ?? 0}%)`
                  : "1-Click Install FFmpeg"}
              </motion.button>

              {installingFfmpeg && ffmpegProgress && (
                <div className="space-y-1.5">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400 transition-all duration-150"
                      style={{ width: `${Math.max(4, ffmpegProgress.percent)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-white/50">
                    {ffmpegProgress.stage === "extracting"
                      ? "Extracting binary into app folder..."
                      : ffmpegProgress.totalBytes > 0
                        ? `${(ffmpegProgress.downloadedBytes / 1048576).toFixed(1)} MB / ${(ffmpegProgress.totalBytes / 1048576).toFixed(1)} MB (${ffmpegProgress.percent}%)`
                        : `${(ffmpegProgress.downloadedBytes / 1048576).toFixed(1)} MB downloaded...`}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Updates & GitHub */}
        <div className="liquid-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GithubLogo size={17} weight="duotone" className="text-violet-300" />
              <h2 className="text-sm font-semibold tracking-tight text-white">
                Updates &amp; About
              </h2>
              <span className="rounded-full liquid-bar px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
                v{appVersion || "0.1.0"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {onOpenLogs && (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={onOpenLogs}
                  className="flex items-center gap-1.5 rounded-full liquid-pill px-3 py-1.5 text-xs font-medium text-white/80 hover:text-white"
                >
                  <FolderOpen size={14} weight="duotone" className="text-violet-300" />
                  Logs
                </motion.button>
              )}
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onOpenGitHub()}
                className="flex items-center gap-1.5 rounded-full liquid-pill px-3.5 py-1.5 text-xs font-medium text-white/90 hover:text-white"
              >
                <GithubLogo size={14} weight="bold" />
                GitHub
                <ArrowSquareOut size={12} weight="bold" className="text-white/60" />
              </motion.button>
            </div>
          </div>

          <LiquidToggle
            checked={settings.autoUpdateCheck}
            onChange={(val) =>
              onSaveSettings({ ...settings, autoUpdateCheck: val }, true)
            }
            label="Automatic updates"
            description="Checks GitHub on launch and every 6 hours, then downloads and applies updates automatically"
          />

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/[0.06]">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              disabled={checkingUpdate || installingUpdate}
              onClick={onCheckUpdate}
              className="flex items-center gap-1.5 rounded-full liquid-pill px-4 py-2 text-xs font-semibold text-white/90 disabled:opacity-50"
            >
              <ArrowsClockwise
                size={14}
                weight="bold"
                className={checkingUpdate ? "animate-spin text-violet-300" : ""}
              />
              {checkingUpdate ? "Checking..." : "Check for Updates"}
            </motion.button>

            {updateInfo?.updateAvailable && updateInfo.downloadUrl && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                disabled={installingUpdate}
                onClick={onInstallUpdate}
                className="flex items-center gap-1.5 rounded-full liquid-pill-active px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <DownloadSimple size={14} weight="bold" />
                {installingUpdate
                  ? updateProgress?.stage === "verifying"
                    ? "Verifying..."
                    : updateProgress?.stage === "launching"
                      ? "Launching Installer..."
                      : `Downloading (${updateProgress?.percent ?? 0}%)`
                  : `Download & Install v${updateInfo.latestVersion}`}
              </motion.button>
            )}

            {updateInfo && !updateInfo.updateAvailable && !checkingUpdate && (
              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/25 px-3 py-1 text-[11px] font-medium text-emerald-200">
                Up to date (v{appVersion || updateInfo.currentVersion})
              </span>
            )}
          </div>

          {installingUpdate && updateProgress && (
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400 transition-all duration-150"
                  style={{ width: `${Math.max(4, updateProgress.percent)}%` }}
                />
              </div>
              <p className="text-[11px] text-white/50">
                {updateProgress.stage === "verifying"
                  ? "Verifying installer signature..."
                  : updateProgress.stage === "launching"
                    ? "Launching passive installer and restarting Mimora..."
                    : updateProgress.totalBytes > 0
                      ? `${(updateProgress.downloadedBytes / 1048576).toFixed(1)} MB / ${(updateProgress.totalBytes / 1048576).toFixed(1)} MB (${updateProgress.percent}%)`
                      : `${(updateProgress.downloadedBytes / 1048576).toFixed(1)} MB downloaded...`}
              </p>
            </div>
          )}

          {updateInfo?.updateAvailable && (
            <div className="rounded-xl bg-white/[0.04] border border-violet-300/20 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-violet-200">
                  Release v{updateInfo.latestVersion} available
                </span>
                <button
                  type="button"
                  onClick={() => onOpenGitHub(updateInfo.releaseUrl)}
                  className="text-[11px] font-medium text-violet-300 hover:text-white underline underline-offset-2"
                >
                  Release Notes
                </button>
              </div>
              {updateInfo.notes && (
                <p className="max-h-24 overflow-y-auto whitespace-pre-line text-[11px] leading-relaxed text-white/60">
                  {updateInfo.notes}
                </p>
              )}
            </div>
          )}

          {updateError && (
            <p className="text-[11px] text-amber-200/85">{updateError}</p>
          )}
        </div>
      </div>
    </div>
  );
}
