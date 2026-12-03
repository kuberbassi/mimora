import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GifItem } from "../types";

const mockUpdate = vi.fn().mockResolvedValue(undefined);
const mockToggleFav = vi.fn().mockResolvedValue(true);

vi.mock("../api", () => ({
  mediaUrl: (p: string) => `asset://${p}`,
  updateGifMetadata: (...args: unknown[]) => mockUpdate(...args),
  toggleFavorite: (...args: unknown[]) => mockToggleFav(...args),
  setFavorite: (...args: unknown[]) => mockToggleFav(...args),
}));

import { TriageView } from "../components/TriageView";

afterEach(() => {
  cleanup();
  mockUpdate.mockClear();
  mockToggleFav.mockClear();
});

const SAMPLE_ITEMS: GifItem[] = [
  {
    id: "gif-1",
    title: "Frieza Entrance",
    filename: "%E3%83%95%E3%83%AA%E3%83%BC%E3%82%B6.gif",
    localPath: "C:\\gifs\\frieza.gif",
    mimeType: "image/gif",
    universe: "live_meme",
    primaryVibe: "general",
    tags: ["dragonball"],
    isFavorite: false,
    useCount: 0,
    lastUsedAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    sourceProvider: "tenor",
    sourceUrl: null,
    shareUrl: null,
    posterPath: null,
    previewPath: null,
    gifPath: null,
    mp4Path: null,
  },
];

describe("TriageView", () => {
  it("stages category/vibe selections including Me IRL until Confirm & Next is clicked", async () => {
    const onUpdated = vi.fn();
    const onConfirmGeneral = vi.fn();
    const onToast = vi.fn();

    render(
      <TriageView
        items={SAMPLE_ITEMS}
        onUpdated={onUpdated}
        onConfirmGeneral={onConfirmGeneral}
        onToast={onToast}
      />
    );

    // Percent-encoded filenames render decoded cleanly
    expect(screen.getByText("フリーザ.gif")).toBeInTheDocument();

    // Selecting Anime and Me IRL must stage without prematurely saving
    fireEvent.click(screen.getByText("Anime & Cartoons"));
    fireEvent.click(screen.getByText("Me IRL"));
    expect(mockUpdate).not.toHaveBeenCalled();

    // Pressing 9 stages General cleanly
    fireEvent.keyDown(window, { key: "9" });
    expect(mockUpdate).not.toHaveBeenCalled();

    // Switch back to Me IRL and confirm
    fireEvent.keyDown(window, { key: "8" });
    fireEvent.click(screen.getByText("Confirm & Next (Enter)"));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        "gif-1",
        "Frieza Entrance",
        "anime_cartoon",
        "me_irl",
        ["dragonball"]
      );
    });
    expect(onConfirmGeneral).not.toHaveBeenCalled();
    expect(onUpdated).toHaveBeenCalled();
  });

  it("invokes onConfirmGeneral when explicitly confirmed as General", async () => {
    const onConfirmGeneral = vi.fn();
    render(
      <TriageView
        items={SAMPLE_ITEMS}
        onUpdated={vi.fn()}
        onConfirmGeneral={onConfirmGeneral}
        onToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText("Confirm & Next (Enter)"));
    await waitFor(() => expect(onConfirmGeneral).toHaveBeenCalledWith("gif-1"));
  });
});
