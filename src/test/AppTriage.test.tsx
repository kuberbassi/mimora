import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import type { GifItem } from "../types";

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
    minimize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn().mockResolvedValue(null),
  save: vi.fn().mockResolvedValue(null),
}));

function makeItem(id: string, title: string, primaryVibe = "general", universe = "anime_cartoon"): GifItem {
  return {
    id,
    title,
    filename: `${id}.gif`,
    localPath: `C:\\gifs\\${id}.gif`,
    mimeType: "image/gif",
    universe,
    primaryVibe,
    tags: [],
    isFavorite: false,
    useCount: 0,
    lastUsedAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    sourceProvider: "local",
    sourceUrl: null,
    shareUrl: null,
    posterPath: null,
    previewPath: null,
    gifPath: null,
    mp4Path: null,
  };
}

let dbItems: GifItem[] = [];

beforeEach(() => {
  localStorage.clear();
  dbItems = [
    makeItem("regulus", "Regulus Corneas", "general", "anime_cartoon"),
    makeItem("subaru", "Subaru Reaction", "general", "anime_cartoon"),
    makeItem("doggo", "Dancing Alien", "laugh", "live_meme"),
  ];

  mockInvoke.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
    if (cmd === "get_settings") {
      return {
        shortcut: "CommandOrControl+Shift+G",
        autoPaste: true,
        closeToTray: true,
        pasteMode: "smart",
        klipyApiKey: "",
        alwaysAnimateGrid: true,
        autoUpdateCheck: false,
        launchAtStartup: false,
      };
    }
    if (cmd === "get_ffmpeg_status") return { installed: true, path: "ffmpeg.exe", source: "app" };
    if (cmd === "get_backup_info") return { autoBackupCount: 0, lastAutoBackup: null };
    if (cmd === "get_app_version") return "0.1.5";
    if (cmd === "get_cached_update") return null;
    if (cmd === "list_collections") return [];

    if (cmd === "search_gifs") {
      const vibe = args?.vibe as string | null | undefined;
      const universe = args?.universe as string | null | undefined;
      const filtered = dbItems.filter((item) => {
        if (vibe && item.primaryVibe !== vibe) return false;
        if (universe && item.universe !== universe) return false;
        return true;
      });
      return { items: filtered, suggestion: null };
    }

    if (cmd === "get_category_counts") {
      const universe = args?.universe as string | null | undefined;
      const subset = dbItems.filter((item) => (!universe ? true : item.universe === universe));
      const vibeMap = new Map<string, number>();
      for (const item of subset) {
        vibeMap.set(item.primaryVibe, (vibeMap.get(item.primaryVibe) ?? 0) + 1);
      }
      return {
        total: dbItems.length,
        animeCartoon: dbItems.filter((i) => i.universe === "anime_cartoon").length,
        liveMeme: dbItems.filter((i) => i.universe === "live_meme").length,
        vibes: Array.from(vibeMap.entries()).map(([vibe, count]) => ({ vibe, count })),
      };
    }

    if (cmd === "update_gif_metadata") {
      const gifId = args?.gifId as string;
      const title = args?.title as string;
      const universe = args?.universe as string;
      const primaryVibe = args?.primaryVibe as string;
      const tags = (args?.tags as string[]) ?? [];
      dbItems = dbItems.map((it) =>
        it.id === gifId ? { ...it, title, universe, primaryVibe, tags } : it
      );
      return undefined;
    }

    if (cmd === "set_favorite") {
      const gifId = args?.gifId as string;
      const favorite = Boolean(args?.favorite);
      dbItems = dbItems.map((it) => (it.id === gifId ? { ...it, isFavorite: favorite } : it));
      return favorite;
    }

    return undefined;
  });
});

afterEach(() => {
  cleanup();
  mockInvoke.mockReset();
});

describe("App Triage Queue Flow", () => {
  it("advances to the next GIF and decrements remaining count after confirming a new mood", async () => {
    render(<App />);

    // Open Triage view
    await waitFor(() => expect(screen.getByText("Triage")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Triage/i }));

    await waitFor(() => {
      expect(screen.getByDisplayValue("Regulus Corneas")).toBeInTheDocument();
      expect(screen.getByText("2 remaining")).toBeInTheDocument();
    });

    // Assign Laugh mood and confirm
    fireEvent.click(screen.getByRole("button", { name: /Laugh/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Next/i }));

    // Immediately moves to next GIF and decrements queue counts
    await waitFor(() => {
      expect(screen.getByDisplayValue("Subaru Reaction")).toBeInTheDocument();
      expect(screen.getByText("1 remaining")).toBeInTheDocument();
      expect(screen.getByText("1 sorted")).toBeInTheDocument();
    });
    expect(screen.queryByDisplayValue("Regulus Corneas")).not.toBeInTheDocument();

    // Confirm remaining item with General keeps advancing until Triage Queue Clear
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Next/i }));
    await waitFor(() => {
      expect(screen.getByText("Triage Queue Clear")).toBeInTheDocument();
    });
  });
});
