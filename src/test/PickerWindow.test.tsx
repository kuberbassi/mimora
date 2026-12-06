import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PickerWindow } from "../components/PickerWindow";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (p: string) => `asset://localhost/${p}`,
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isVisible: vi.fn().mockResolvedValue(false),
    setFocus: vi.fn().mockResolvedValue(undefined),
    hide: vi.fn().mockResolvedValue(undefined),
  }),
}));

beforeEach(() => {
  mockInvoke.mockImplementation(async (cmd: string) => {
    if (cmd === "picker_ready") return true;
    if (cmd === "get_settings") {
      return {
        shortcut: "CommandOrControl+Shift+G",
        autoPaste: true,
        closeToTray: true,
        pasteMode: "smart",
        klipyApiKey: "",
        alwaysAnimateGrid: true,
        autoUpdateCheck: true,
        launchAtStartup: false,
      };
    }
    if (cmd === "search_gifs") {
      return {
        items: [
          {
            id: "gif-1",
            title: "Gojo Hype",
            filename: "gojo-hype.gif",
            localPath: "C:\\gifs\\gojo-hype.gif",
            mimeType: "image/gif",
            universe: "anime_cartoon",
            primaryVibe: "hype",
            tags: ["gojo"],
            isFavorite: false,
            useCount: 1,
            lastUsedAt: null,
            createdAt: "2026-01-01T00:00:00Z",
            sourceProvider: null,
            sourceUrl: null,
            shareUrl: null,
            posterPath: null,
            previewPath: null,
            gifPath: null,
            mp4Path: null,
          },
        ],
        suggestion: null,
      };
    }
    return undefined;
  });
});

afterEach(() => {
  cleanup();
  mockInvoke.mockReset();
});

describe("PickerWindow", () => {
  it("signals picker_ready, loads library items on first open, and handles Escape", async () => {
    render(<PickerWindow />);

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("picker_ready");
    });

    await waitFor(() => {
      expect(screen.getByText("1 clips")).toBeInTheDocument();
    });

    const input = screen.getByPlaceholderText(/Search reactions/i);
    fireEvent.change(input, { target: { value: "gojo" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect((input as HTMLInputElement).value).toBe("");

    fireEvent.keyDown(input, { key: "Escape" });
    expect(mockInvoke).toHaveBeenCalledWith("hide_picker");
  });
});
