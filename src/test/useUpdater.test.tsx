import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UpdateInfo } from "../types";

const mockCheck = vi.fn();
const mockInstall = vi.fn();
const listeners = new Map<string, (ev: { payload: unknown }) => void>();

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (event: string, cb: (ev: { payload: unknown }) => void) => {
    listeners.set(event, cb);
    return () => {
      listeners.delete(event);
    };
  }),
}));

vi.mock("../api", () => ({
  getAppVersion: vi.fn().mockResolvedValue("0.1.6"),
  getCachedUpdate: vi.fn().mockResolvedValue(null),
  checkForUpdate: (...args: unknown[]) => mockCheck(...args),
  downloadAndInstallUpdate: (...args: unknown[]) => mockInstall(...args),
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
  openLogsDir: vi.fn().mockResolvedValue(undefined),
}));

import { useUpdater } from "../hooks/useUpdater";

const UPDATE_INFO: UpdateInfo = {
  currentVersion: "0.1.6",
  latestVersion: "0.1.7",
  updateAvailable: true,
  releaseUrl: "https://github.com/kuberbassi/mimora/releases/tag/v0.1.7",
  downloadUrl: "https://github.com/kuberbassi/mimora/releases/download/v0.1.7/Mimora_0.1.7_x64-setup.exe",
  assetName: "Mimora_0.1.7_x64-setup.exe",
  assetSize: 4_300_000,
  sha256Digest: "abcd",
  notes: "Automatic updates",
};

afterEach(() => {
  vi.clearAllMocks();
  listeners.clear();
});

describe("useUpdater", () => {
  it("automatically downloads and installs after check when autoUpdateEnabled is true", async () => {
    mockCheck.mockResolvedValue(UPDATE_INFO);
    mockInstall.mockResolvedValue(undefined);
    const onToast = vi.fn();

    const { result } = renderHook(() => useUpdater(onToast, true));
    await waitFor(() => expect(result.current.appVersion).toBe("0.1.6"));

    await act(async () => {
      await result.current.handleCheckUpdate();
    });

    expect(mockCheck).toHaveBeenCalledTimes(1);
    expect(mockInstall).toHaveBeenCalledWith(UPDATE_INFO);
    expect(onToast).toHaveBeenCalledWith("Installing Mimora v0.1.7...");
  });

  it("keeps manual install button instead of auto-installing when autoUpdateEnabled is false", async () => {
    mockCheck.mockResolvedValue(UPDATE_INFO);
    const onToast = vi.fn();

    const { result } = renderHook(() => useUpdater(onToast, false));
    await waitFor(() => expect(result.current.appVersion).toBe("0.1.6"));

    await act(async () => {
      await result.current.handleCheckUpdate();
    });

    expect(mockInstall).not.toHaveBeenCalled();
    expect(result.current.updateInfo?.latestVersion).toBe("0.1.7");
    expect(onToast).toHaveBeenCalledWith("Mimora v0.1.7 is available");
  });

  it("reflects background tray update progress events in hook state", async () => {
    const onToast = vi.fn();
    const { result } = renderHook(() => useUpdater(onToast, true));
    await waitFor(() => expect(listeners.has("update-installing")).toBe(true));

    act(() => {
      listeners.get("update-installing")?.({ payload: true });
      listeners.get("update-progress")?.({
        payload: { stage: "downloading", downloadedBytes: 1000, totalBytes: 2000, percent: 50 },
      });
    });

    expect(result.current.installingUpdate).toBe(true);
    expect(result.current.updateProgress?.percent).toBe(50);

    act(() => {
      listeners.get("update-error")?.({ payload: "Network timeout" });
    });

    expect(result.current.installingUpdate).toBe(false);
    expect(result.current.updateError).toBe("Network timeout");
    expect(onToast).toHaveBeenCalledWith("Update failed: Network timeout");
  });
});
