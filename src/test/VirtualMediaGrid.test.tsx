import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VirtualMediaGrid } from "../components/VirtualMediaGrid";

afterEach(cleanup);

describe("VirtualMediaGrid", () => {
  it.each(["main", "picker"] as const)("requests another page after returning to trending in %s", (variant) => {
    const items = Array.from({ length: 8 }, (_, i) => ({ id: `clip-${i}` }));
    const onEndReached = vi.fn();
    const grid = (paginationKey: string) => (
      <VirtualMediaGrid items={items} variant={variant} paginationKey={paginationKey} hasMore
        onEndReached={onEndReached} getKey={(item) => item.id} renderItem={(item) => <div>{item.id}</div>} />
    );
    const { rerender } = render(grid(""));
    expect(onEndReached).toHaveBeenCalledTimes(1);
    rerender(grid("cats"));
    expect(onEndReached).toHaveBeenCalledTimes(2);
    rerender(grid(""));
    expect(onEndReached).toHaveBeenCalledTimes(3);
  });
  it("mounts only the windowed subset of tiles and stays valid when items shrink", () => {
    const manyItems = Array.from({ length: 200 }, (_, i) => ({
      id: `item-${i}`,
      title: `Clip ${i}`,
    }));

    const { rerender } = render(
      <VirtualMediaGrid
        items={manyItems}
        variant="main"
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    const mounted = screen.getAllByTestId("vtile");
    expect(mounted.length).toBeGreaterThan(0);
    expect(mounted.length).toBeLessThan(60);

    // Simulate filtering down to 3 items while scrolled
    const fewItems = manyItems.slice(0, 3);
    rerender(
      <VirtualMediaGrid
        items={fewItems}
        variant="main"
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    expect(screen.getAllByTestId("vtile")).toHaveLength(3);
    expect(screen.getByText("Clip 0")).toBeInTheDocument();
    expect(screen.getByText("Clip 2")).toBeInTheDocument();
  });

  it("keeps spacer DOM structure stable and does not re-fire onEndReached for the same item count", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({
      id: `clip-${i}`,
      title: `Clip ${i}`,
    }));
    const onEndReached = vi.fn();

    const { rerender } = render(
      <VirtualMediaGrid
        items={items}
        variant="main"
        hasMore
        onEndReached={onEndReached}
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    expect(onEndReached).toHaveBeenCalledTimes(1);

    // Re-rendering with same items count and hasMore must not fire duplicate pagination
    rerender(
      <VirtualMediaGrid
        items={[...items]}
        variant="main"
        hasMore
        onEndReached={onEndReached}
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    expect(onEndReached).toHaveBeenCalledTimes(1);
  });

  it("preserves scroll position when new pages append while activeIndex stays at 0", () => {
    const scrollerRef = { current: null as HTMLDivElement | null };
    const page1 = Array.from({ length: 36 }, (_, i) => ({
      id: `clip-${i}`,
      title: `Clip ${i}`,
    }));

    const { rerender } = render(
      <VirtualMediaGrid
        items={page1}
        variant="picker"
        scrollContainerRef={scrollerRef}
        activeIndex={0}
        hasMore
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    const scroller = scrollerRef.current!;
    expect(scroller).not.toBeNull();
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 420 });
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1800 });
    scroller.scrollTop = 920;

    // Appending page 2 with unchanged activeIndex=0 must NOT reset scrollTop to 0
    const page2 = [
      ...page1,
      ...Array.from({ length: 36 }, (_, i) => ({
        id: `clip-${36 + i}`,
        title: `Clip ${36 + i}`,
      })),
    ];

    rerender(
      <VirtualMediaGrid
        items={page2}
        variant="picker"
        scrollContainerRef={scrollerRef}
        activeIndex={0}
        hasMore
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    expect(scroller.scrollTop).toBe(920);
  });
});
