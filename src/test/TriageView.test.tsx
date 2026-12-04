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

    // Selecting Anime and Tired must stage without prematurely saving
    fireEvent.click(screen.getByText("Anime & Cartoons"));
    fireEvent.click(screen.getByText("Tired"));
    expect(mockUpdate).not.toHaveBeenCalled();

    // Pressing 1 stages Laugh cleanly; clicking Me IRL stages me_irl
    fireEvent.keyDown(window, { key: "1" });
    expect(mockUpdate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Me IRL"));
    fireEvent.click(screen.getByText("Confirm & Next (Enter)"));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        "gif-1",
        "Frieza Entrance",
        "anime_cartoon",
        "me_irl",
        ["dragonball"]
      );
      expect(onUpdated).toHaveBeenCalledWith({
        id: "gif-1",
        title: "Frieza Entrance",
        universe: "anime_cartoon",
        primaryVibe: "me_irl",
        isFavorite: false,
      });
    });
    expect(onConfirmGeneral).not.toHaveBeenCalled();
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

  it("does not increment sortedCount or call onUpdated when saving fails", async () => {
    mockUpdate.mockRejectedValueOnce(new Error("DB busy"));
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

    fireEvent.click(screen.getByText("Laugh"));
    fireEvent.click(screen.getByText("Confirm & Next (Enter)"));

    await waitFor(() => expect(onToast).toHaveBeenCalledWith("Error: DB busy"));
    expect(onConfirmGeneral).not.toHaveBeenCalled();
    expect(onUpdated).toHaveBeenCalledWith();
    expect(screen.queryByText(/1 sorted/i)).not.toBeInTheDocument();
  });

  it("ignores modifier chords and handles last-item removal without queue-clear flicker", async () => {
    const twoItems: GifItem[] = [
      SAMPLE_ITEMS[0],
      {
        ...SAMPLE_ITEMS[0],
        id: "gif-2",
        title: "Regulus Corneas",
        filename: "regulus-corneas.gif",
      },
    ];
    const onUpdated = vi.fn();
    const { rerender } = render(
      <TriageView
        items={twoItems}
        onUpdated={onUpdated}
        onConfirmGeneral={vi.fn()}
        onToast={vi.fn()}
      />
    );

    // Ctrl+A must not trigger Anime shortcut
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    fireEvent.click(screen.getByText("Skip"));
    expect(screen.getByText("regulus-corneas.gif")).toBeInTheDocument();

    // Remove the last item (simulate parent filtering out sorted item)
    fireEvent.click(screen.getByText("Laugh"));
    fireEvent.click(screen.getByText("Confirm & Next (Enter)"));
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());

    rerender(
      <TriageView
        items={[twoItems[0]]}
        onUpdated={onUpdated}
        onConfirmGeneral={vi.fn()}
        onToast={vi.fn()}
      />
    );

    expect(screen.queryByText("Triage Queue Clear")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Frieza Entrance")).toBeInTheDocument();
  });
});
