import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsView } from "../components/SettingsView";
import type { AppSettings, UpdateInfo } from "../types";

const BASE_SETTINGS: AppSettings = {
  shortcut: "CommandOrControl+Shift+G",
  autoPaste: true,
  closeToTray: true,
  pasteMode: "smart",
  alwaysAnimateGrid: true,
  autoUpdateCheck: true,
  launchAtStartup: false,
};

afterEach(() => {
  cleanup();
});

describe("SettingsView Updates & GitHub", () => {
  it("displays version, triggers GitHub link, update check, and install flow", () => {
    const onOpenGitHub = vi.fn();
    const onCheckUpdate = vi.fn();
    const onInstallUpdate = vi.fn();
    const onSaveSettings = vi.fn();
    const onOpenLogs = vi.fn();

    const availableUpdate: UpdateInfo = {
      currentVersion: "0.1.0",
      latestVersion: "0.2.0",
      updateAvailable: true,
      releaseUrl: "https://github.com/kuberbassi/mimora/releases/tag/v0.2.0",
      downloadUrl: "https://github.com/kuberbassi/mimora/releases/download/v0.2.0/Mimora_0.2.0_x64-setup.exe",
      assetName: "Mimora_0.2.0_x64-setup.exe",
      assetSize: 4_200_000,
      sha256Digest: null,
      notes: "- Added new update",
    };

    render(
      <SettingsView
        settings={BASE_SETTINGS}
        appVersion="0.1.0"
        backupInfo={null}
        ffmpegStatus={{ installed: false, path: null, source: null }}
        installingFfmpeg={false}
        ffmpegProgress={null}
        updateInfo={availableUpdate}
        checkingUpdate={false}
        installingUpdate={false}
        updateProgress={null}
        updateError={null}
        onSaveSettings={onSaveSettings}
        onExportBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onRequestFactoryReset={vi.fn()}
        onInstallFfmpeg={vi.fn()}
        onCheckUpdate={onCheckUpdate}
        onInstallUpdate={onInstallUpdate}
        onOpenGitHub={onOpenGitHub}
        onOpenLogs={onOpenLogs}
      />
    );

    expect(screen.getByText("v0.1.0")).toBeInTheDocument();
    expect(screen.getByText("Release v0.2.0 available")).toBeInTheDocument();
    expect(screen.queryByText("KLIPY API")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("GitHub"));
    expect(onOpenGitHub).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Kuber Bassi" }));
    expect(onOpenGitHub).toHaveBeenCalledWith("https://kuberbassi.com");

    fireEvent.click(screen.getByRole("button", { name: "Mimora on GitHub" }));
    expect(onOpenGitHub).toHaveBeenCalledWith("https://github.com/kuberbassi/mimora");

    fireEvent.click(screen.getByRole("button", { name: "Email me@kuberbassi.com" }));
    expect(onOpenGitHub).toHaveBeenCalledWith("mailto:me@kuberbassi.com");

    fireEvent.click(screen.getByText("Logs"));
    expect(onOpenLogs).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Check for Updates"));
    expect(onCheckUpdate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Download & Install v0.2.0"));
    expect(onInstallUpdate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Automatic updates"));
    expect(onSaveSettings).toHaveBeenCalledWith(
      expect.objectContaining({ autoUpdateCheck: false }),
      true
    );

    fireEvent.click(screen.getByText("Start with Windows"));
    expect(onSaveSettings).toHaveBeenCalledWith(
      expect.objectContaining({ launchAtStartup: true }),
      true
    );
  });
});
