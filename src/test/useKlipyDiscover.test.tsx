import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExternalGifResult } from "../types";

const mockSearch = vi.fn();
const mockMatch = vi.fn().mockResolvedValue({});
const mockStar = vi.fn();
const mockSetFav = vi.fn().mockResolvedValue(true);
const mockListen = vi.fn().mockResolvedValue(() => {});

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => mockListen(...args),
}));

vi.mock("../api", () => ({
  searchKlipyGifs: (...args: unknown[]) => mockSearch(...args),
  matchOwnedUrls: (...args: unknown[]) => mockMatch(...args),
  starKlipyGif: (...args: unknown[]) => mockStar(...args),
  setFavorite: (...args: unknown[]) => mockSetFav(...args),
}));

import { useKlipyDiscover } from "../hooks/useKlipyDiscover";

const SAMPLE_CLIP: ExternalGifResult = {
  id: "klipy-42",
  provider: "klipy",
  title: "Wave Hello",
  previewUrl: "https://cdn.example/wave-preview.gif",
  downloadUrl: "https://cdn.example/wave.gif",
  tags: ["wave"],
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("useKlipyDiscover", () => {
  it("updates favourites when another library view changes them", async () => {
    mockSearch.mockResolvedValue({ results: [SAMPLE_CLIP], hasMore: false });
    mockMatch.mockResolvedValueOnce({ [SAMPLE_CLIP.downloadUrl]: "local-42" });
    const { result } = renderHook(() => useKlipyDiscover({ enabled: true, query: "" }));
    await waitFor(() => expect(result.current.isItemStarred(SAMPLE_CLIP.id)).toBe(true));
    const refresh = mockListen.mock.calls.find(([event]) => event === "library-changed")?.[1];
    expect(refresh).toBeTypeOf("function");
    mockMatch.mockResolvedValueOnce({});
    await act(async () => { await refresh(); });
    expect(result.current.isItemStarred(SAMPLE_CLIP.id)).toBe(false);
  });

  it("optimistically stars immediately before download finishes and handles rapid unstar", async () => {
    mockSearch.mockResolvedValue({ results: [SAMPLE_CLIP], hasMore: false });

    let resolveStar!: (id: string) => void;
    mockStar.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveStar = resolve;
        })
    );

    const { result } = renderHook(() => useKlipyDiscover({ enabled: true, query: "" }));
    await waitFor(() => expect(result.current.results).toHaveLength(1));

    act(() => {
      const outcome = result.current.toggleStar(SAMPLE_CLIP);
      expect(outcome).toBe("starred");
    });

    // Flipped synchronously with zero delay while network request is still pending
    expect(result.current.isItemStarred("klipy-42")).toBe(true);
    await waitFor(() => expect(mockStar).toHaveBeenCalledTimes(1));

    // User immediately changes their mind and unstars while download is in-flight
    act(() => {
      const outcome = result.current.toggleStar(SAMPLE_CLIP);
      expect(outcome).toBe("removed");
    });
    expect(result.current.isItemStarred("klipy-42")).toBe(false);

    await act(async () => {
      resolveStar("local-gif-42");
    });

    await waitFor(() => {
      expect(mockSetFav).toHaveBeenCalledWith("local-gif-42", false);
    });
    expect(result.current.isItemStarred("klipy-42")).toBe(false);
  });

  it("rolls back optimistic star and surfaces error if starKlipyGif fails", async () => {
    mockSearch.mockResolvedValue({ results: [SAMPLE_CLIP], hasMore: false });
    mockStar.mockRejectedValue(new Error("Network offline"));
    const onSyncError = vi.fn();

    const { result } = renderHook(() =>
      useKlipyDiscover({ enabled: true, query: "", onSyncError })
    );
    await waitFor(() => expect(result.current.results).toHaveLength(1));

    act(() => {
      result.current.toggleStar(SAMPLE_CLIP);
    });
    expect(result.current.isItemStarred("klipy-42")).toBe(true);

    await waitFor(() => expect(onSyncError).toHaveBeenCalled());
    expect(result.current.isItemStarred("klipy-42")).toBe(false);
  });

  it("deduplicates pagination, prevents concurrent duplicate loads, and stops when a page adds zero new items", async () => {
    const page2Item: ExternalGifResult = { ...SAMPLE_CLIP, id: "klipy-99", downloadUrl: "https://cdn.example/99.gif" };
    mockSearch
      .mockResolvedValueOnce({ results: [SAMPLE_CLIP], hasMore: true })
      .mockResolvedValueOnce({ results: [page2Item], hasMore: true })
      .mockResolvedValueOnce({ results: [page2Item], hasMore: true });

    const { result } = renderHook(() => useKlipyDiscover({ enabled: true, query: "pa san", debounceMs: 50 }));
    await waitFor(() => expect(result.current.results).toHaveLength(1));

    // Double call to loadNextPage must only trigger page 2 once
    act(() => {
      result.current.loadNextPage();
      result.current.loadNextPage();
    });

    await waitFor(() => expect(result.current.results).toHaveLength(2));
    expect(mockSearch).toHaveBeenCalledTimes(2);
    expect(mockSearch).toHaveBeenNthCalledWith(2, "pa san", 2);

    // Next page returns only duplicates: should stop pagination cleanly without jumping back to page 1
    act(() => {
      result.current.loadNextPage();
    });
    await waitFor(() => expect(mockSearch).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.hasMore).toBe(false));
    expect(result.current.results.map((r) => r.id)).toEqual(["klipy-42", "klipy-99"]);
  });
});
